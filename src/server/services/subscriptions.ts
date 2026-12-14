import { Prisma, type BillingCycle, type Plan } from "@/generated/prisma/client";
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

export const scheduledChange = (organizationId: string, now = new Date()) => ({
  organizationId,
  status: "ACTIVE" as const,
  startsAt: { gt: now },
});

export const checkoutCutoff = (now: Date) => new Date(now.getTime() - 30 * 60_000);

export const openCheckout = (organizationId: string, now: Date) => ({
  organizationId,
  status: "CREATED" as const,
  createdAt: { gt: checkoutCutoff(now) },
});

/** Filter for subscriptions in effect at `now`. */
export const inEffect = (now = new Date()) => ({ ...isLive(now), startsAt: { lte: now } });

/** The organization's subscription right now, or null when it has expired. */
export const currentSubscription = (organizationId: string, tx: Tx = db) =>
  tx.subscription.findFirst({ where: { organizationId, ...inEffect() }, include: { plan: true } });

/** Subscription history, newest first. */
export async function subscriptionHistory(organizationId: string, paging: { skip: number; take: number }) {
  const where = { organizationId };
  const [items, total] = await Promise.all([
    db.subscription.findMany({
      where,
      ...paging,
      include: { plan: true },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    }),
    db.subscription.count({ where }),
  ]);
  return { items, total };
}

export const scheduledFreeChange = (organizationId: string) =>
  db.subscription.findFirst({
    where: { ...scheduledChange(organizationId), billingCycle: null },
    include: { plan: true },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });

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
export async function seatCounts(organizationId: string, tx: Tx = db) {
  const [members, invites] = await Promise.all([
    tx.membership.count({ where: { organizationId, status: "ACTIVE" } }),
    tx.invitation.count({ where: { organizationId, expiresAt: { gt: new Date() } } }),
  ]);
  return { members, used: members + invites };
}

export const seatsUsed = async (organizationId: string, tx?: Tx) => (await seatCounts(organizationId, tx)).used;

// Hold the cap stable while changing the seat count or scheduling a change. A plan edit takes an exclusive row lock.
export function lockPlanLimits(tx: Tx, planIds: string[]) {
  return tx.$queryRaw`SELECT id FROM "Plan" WHERE id IN (${Prisma.join(planIds)}) ORDER BY id FOR SHARE`;
}

export const capacityProblem = (plan: Pick<Plan, "maxMembers" | "name">, used: number) =>
  used > plan.maxMembers
    ? `${plan.name} allows ${plan.maxMembers} members and you have ${used}, including pending invites. Remove some first.`
    : null;

/** Rejects when the plan has no seat left. The caller must hold the organization lock. */
export async function assertSeatAvailable(tx: Tx, organizationId: string) {
  const now = new Date();
  const current = await tx.subscription.findFirst({
    where: { organizationId, ...inEffect(now) },
    select: { planId: true },
  });
  if (!current)
    throw new AppError(402, "SUBSCRIPTION_INACTIVE", "The subscription has expired. Choose a plan to continue.");
  const future = await tx.subscription.findMany({
    where: scheduledChange(organizationId, now),
    select: { planId: true },
  });
  const orders = await tx.payment.findMany({ where: openCheckout(organizationId, now), select: { planId: true } });
  const planIds = [
    ...new Set([current.planId, ...future.map((row) => row.planId), ...orders.map((row) => row.planId)]),
  ];
  await lockPlanLimits(tx, planIds);
  const { maxMembers, name } = await tx.plan.findFirstOrThrow({
    where: { id: { in: planIds } },
    orderBy: [{ maxMembers: "asc" }, { id: "asc" }],
    select: { maxMembers: true, name: true },
  });
  if ((await seatsUsed(organizationId, tx)) >= maxMembers)
    throw conflict(
      `The ${name} plan allows ${maxMembers} members. Review your current plan and upcoming changes.`,
      "PLAN_LIMIT_BLOCKED",
    );
}

/** Checks shared by free and paid plan selection. */
export async function assertSelectable(organizationId: string, planId: string, tx: Tx) {
  await lockPlanLimits(tx, [planId]);
  const plan = await tx.plan.findFirst({ where: { id: planId, isActive: true } });
  if (!plan) throw notFound("Plan");
  const problem = capacityProblem(plan, await seatsUsed(organizationId, tx));
  if (problem) throw conflict(problem, "PLAN_LIMIT_BLOCKED");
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
    await lockOrg(tx, ctx.organizationId);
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
