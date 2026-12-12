import type { BillingCycle, Plan } from "@/generated/prisma/client";
import { audit } from "../audit";
import { db, lockOrg, type Tx } from "../db";
import { AppError, conflict, notFound } from "../errors";
import type { OrgContext } from "../session";

// A subscription is "current" when now falls inside [startsAt, endsAt). Being time-based, expiry and
// scheduled changes take effect on their own, with no background job that could fail to run.

const isLive = (now: Date) => ({
  status: "ACTIVE" as const,
  OR: [{ endsAt: null }, { endsAt: { gt: now } }],
});

/** Filter for subscriptions in effect at `now`. */
export const inEffect = (now = new Date()) => ({ ...isLive(now), startsAt: { lte: now } });

/** The organization's subscription right now, or null when it has expired. */
export const currentSubscription = (organizationId: string, tx: Tx = db) =>
  tx.subscription.findFirst({ where: { organizationId, ...inEffect() }, include: { plan: true } });

/** Every subscription the organization has had, newest first. */
export const subscriptionHistory = (organizationId: string) =>
  db.subscription.findMany({ where: { organizationId }, include: { plan: true }, orderBy: { startsAt: "desc" } });

/** Plans an organization can choose. */
export const activePlans = () => db.plan.findMany({ where: { isActive: true }, orderBy: { tier: "asc" } });

export const isFree = (plan: Pick<Plan, "monthlyPrice" | "yearlyPrice">) =>
  plan.monthlyPrice === 0 && plan.yearlyPrice === 0;

/** Adds a month or year, clamped to the target month's last day (31 Jan -> 28 Feb). */
export function addCycle(from: Date, cycle: BillingCycle) {
  const date = new Date(from);
  date.setUTCMonth(date.getUTCMonth() + (cycle === "YEARLY" ? 12 : 1));
  if (date.getUTCDate() !== from.getUTCDate()) date.setUTCDate(0);
  return date;
}

/**
 * The plan-change rule:
 *  - moving to a higher tier, or from a free/expired plan, takes effect immediately;
 *  - anything else (downgrade, renewal, cycle switch) starts when paid time runs out.
 * Paid time that is already queued is moved back, never discarded.
 * The caller must hold the organization lock and, for a paid plan, must have verified the payment.
 */
export async function applyPlan(tx: Tx, organizationId: string, plan: Plan, cycle: BillingCycle | null) {
  const now = new Date();
  const live = await tx.subscription.findMany({
    where: { organizationId, ...isLive(now) },
    include: { plan: true },
    orderBy: { startsAt: "asc" },
  });
  const current = live.find((s) => s.startsAt <= now);
  const future = live.filter((s) => s.startsAt > now);

  // A queued free plan cost nothing, so any newer choice replaces it.
  await tx.subscription.updateMany({
    where: { id: { in: future.filter((s) => !s.billingCycle).map((s) => s.id) } },
    data: { status: "CANCELLED" },
  });
  const queue = future.filter((s) => s.billingCycle);

  const immediate = !current?.endsAt || (cycle !== null && plan.tier > current.plan.tier);
  const startsAt = immediate ? now : (queue.at(-1)?.endsAt ?? current.endsAt ?? now);
  const endsAt = cycle && addCycle(startsAt, cycle);

  if (immediate) {
    if (current) await tx.subscription.update({ where: { id: current.id }, data: { status: "REPLACED", endsAt: now } });
    let cursor = endsAt;
    for (const { id, billingCycle } of queue) {
      if (!cursor || !billingCycle) break;
      const queuedEnd = addCycle(cursor, billingCycle);
      await tx.subscription.update({ where: { id }, data: { startsAt: cursor, endsAt: queuedEnd } });
      cursor = queuedEnd;
    }
  }
  return tx.subscription.create({
    data: { organizationId, planId: plan.id, billingCycle: cycle, startsAt, endsAt },
    include: { plan: true },
  });
}

/** Seats in use: active members plus invitations that can still be accepted. */
export async function seatsUsed(organizationId: string, tx: Tx = db) {
  const members = await tx.membership.count({ where: { organizationId, status: "ACTIVE" } });
  const invites = await tx.invitation.count({ where: { organizationId, expiresAt: { gt: new Date() } } });
  return members + invites;
}

/** Rejects when the plan has no seat left. The caller must hold the organization lock. */
export async function assertSeatAvailable(tx: Tx, organizationId: string) {
  const subscription = await currentSubscription(organizationId, tx);
  if (!subscription)
    throw new AppError(402, "SUBSCRIPTION_INACTIVE", "The subscription has expired. Choose a plan to continue.");
  const { maxMembers, name } = subscription.plan;
  if ((await seatsUsed(organizationId, tx)) >= maxMembers)
    throw conflict(`The ${name} plan allows ${maxMembers} members. Upgrade to add more.`, "PLAN_LIMIT_BLOCKED");
}

/** Checks shared by free and paid plan selection. */
export async function assertSelectable(organizationId: string, planId: string, tx: Tx = db) {
  const plan = await tx.plan.findFirst({ where: { id: planId, isActive: true } });
  if (!plan) throw notFound("Plan");
  const used = await seatsUsed(organizationId, tx);
  if (used > plan.maxMembers)
    throw conflict(
      `${plan.name} allows ${plan.maxMembers} members and you have ${used}, including pending invites. Remove some first.`,
      "PLAN_LIMIT_BLOCKED",
    );
  return plan;
}

/** Moves to a free plan, now or when paid time runs out. @throws 402 for a paid plan. */
export async function selectFreePlan(ctx: OrgContext, planId: string) {
  const { organizationId, userId, userName } = ctx;
  return db.$transaction(async (tx) => {
    await lockOrg(tx, organizationId);
    const plan = await assertSelectable(organizationId, planId, tx);
    if (!isFree(plan)) throw new AppError(402, "PAYMENT_REQUIRED", "This plan needs a payment.");
    const current = await currentSubscription(organizationId, tx);
    if (current?.planId === planId) throw conflict("You are already on this plan.");
    const subscription = await applyPlan(tx, organizationId, plan, null);
    await audit(tx, {
      organizationId,
      actorId: userId,
      action: "subscription.changed",
      message:
        subscription.startsAt > new Date()
          ? `${userName} scheduled a move to ${plan.name} at the end of the paid period`
          : `${userName} switched to the ${plan.name} plan`,
    });
    return subscription;
  });
}

/** Undoes a scheduled move to a free plan. A period that was paid for can't be cancelled here. */
export async function cancelScheduledChange(ctx: OrgContext) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.subscription.updateMany({
      where: { organizationId: ctx.organizationId, status: "ACTIVE", billingCycle: null, startsAt: { gt: new Date() } },
      data: { status: "CANCELLED" },
    });
    if (!count) throw notFound("Scheduled change");
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "subscription.schedule_cancelled",
      message: `${ctx.userName} cancelled the scheduled plan change`,
    });
  });
}

/** Every organization starts on the lowest active free plan, if the platform offers one. */
export async function startOnFreePlan(tx: Tx, organizationId: string) {
  const plan = await tx.plan.findFirst({
    where: { isActive: true, monthlyPrice: 0, yearlyPrice: 0 },
    orderBy: { tier: "asc" },
  });
  if (plan) await applyPlan(tx, organizationId, plan, null);
}
