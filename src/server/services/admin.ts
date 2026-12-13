import "server-only";
import type { z } from "zod";
import type { OrgStatus, PaymentStatus, UserStatus } from "@/generated/prisma/enums";
import type { planSchema } from "@/lib/schemas";
import { audit } from "../audit";
import { db, lockUser, type Prisma } from "../db";
import { conflict, notFound } from "../errors";
import type { AdminContext } from "../session";
import { inEffect } from "./subscriptions";

type Paging = { page: number; pageSize: number };
const paged = ({ page, pageSize }: Paging) => ({ skip: (page - 1) * pageSize, take: pageSize });
const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

const planName = { plan: { select: { name: true } } };
const orgName = { organization: { select: { id: true, name: true } } };

async function revenueSince(since?: Date) {
  const rows = await db.payment.groupBy({
    by: ["currency"],
    where: { status: "PAID", paidAt: { gte: since } },
    _sum: { amount: true },
    orderBy: { currency: "asc" },
  });
  return rows.map((r) => ({ currency: r.currency, amount: r._sum.amount ?? 0 }));
}

/** Totals and recent activity across every organization. */
export async function platformOverview() {
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);
  const [organizations, suspended, users, activeSubscriptions, revenue, monthRevenue, activity] = await Promise.all([
    db.organization.count(),
    db.organization.count({ where: { status: "SUSPENDED" } }),
    db.user.count(),
    db.subscription.count({ where: inEffect() }),
    revenueSince(),
    revenueSince(monthAgo),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { organization: { select: { name: true } }, actor: { select: { name: true } } },
    }),
  ]);
  const active = organizations - suspended;
  return { organizations, active, suspended, users, activeSubscriptions, revenue, monthRevenue, activity };
}

/** Every organization, searched by name or member email. */
export async function listOrganizations(filter: Paging & { q?: string; status?: OrgStatus; planId?: string }) {
  const { q, status, planId } = filter;
  const where: Prisma.OrganizationWhereInput = {
    status,
    ...(q && { OR: [{ name: contains(q) }, { memberships: { some: { user: { email: contains(q) } } } }] }),
    ...(planId && { subscriptions: { some: { planId, ...inEffect() } } }),
  };
  const [items, total] = await Promise.all([
    db.organization.findMany({
      where,
      ...paged(filter),
      orderBy: { createdAt: "desc" },
      include: {
        // The same people as seatsUsed() in subscriptions.ts, counted for the whole page at once.
        _count: {
          select: {
            memberships: { where: { status: "ACTIVE" } },
            invitations: { where: { expiresAt: { gt: new Date() } } },
          },
        },
        subscriptions: { where: inEffect(), include: { plan: { select: { name: true, maxMembers: true } } } },
      },
    }),
    db.organization.count({ where }),
  ]);
  return { items: items.map((o) => ({ ...o, seatsUsed: o._count.memberships + o._count.invitations })), total };
}

/** One organization with its members, subscriptions and payments. */
export async function organizationDetail(id: string) {
  const organization = await db.organization.findUnique({
    where: { id },
    include: {
      memberships: { include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } },
      subscriptions: { include: planName, orderBy: { startsAt: "desc" } },
      payments: { include: planName, orderBy: { createdAt: "desc" } },
    },
  });
  if (!organization) throw notFound("Organization");
  return organization;
}

/** Suspends or reactivates an organization. Its data is kept either way. */
export async function setOrganizationStatus(ctx: AdminContext, id: string, status: OrgStatus) {
  return db.$transaction(async (tx) => {
    const organization = await tx.organization.findUnique({ where: { id } });
    if (!organization) throw notFound("Organization");
    if (organization.status === status) throw conflict(`This organization is already ${status.toLowerCase()}.`);
    const verb = status === "SUSPENDED" ? "suspended" : "reactivated";
    await audit(tx, {
      organizationId: id,
      actorId: ctx.userId,
      action: `organization.${verb}`,
      message: `${organization.name} was ${verb} by the platform`,
    });
    return tx.organization.update({ where: { id }, data: { status } });
  });
}

/** Every user on the platform, searched by name or email. */
export async function listUsers({ q, ...paging }: Paging & { q?: string }) {
  const where: Prisma.UserWhereInput = q ? { OR: [{ name: contains(q) }, { email: contains(q) }] } : {};
  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      ...paged(paging),
      orderBy: { createdAt: "desc" },
      include: { memberships: { include: orgName } },
    }),
    db.user.count({ where }),
  ]);
  return { items, total };
}

/** Enables or disables a login. Disabling signs the user out. */
export async function setUserStatus(ctx: AdminContext, id: string, status: UserStatus) {
  return db.$transaction(async (tx) => {
    await lockUser(tx, id);
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) throw notFound("User");
    if (user.isPlatformAdmin) throw conflict("A Master Admin account can't be disabled here.");
    if (status === "DISABLED") await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, {
      actorId: ctx.userId,
      action: "user.status_changed",
      message: `${user.email} was ${status === "ACTIVE" ? "enabled" : "disabled"}`,
    });
    return tx.user.update({ where: { id }, data: { status } });
  });
}

/** Every plan, with how many organizations are on it. */
export const listPlans = () =>
  db.plan.findMany({
    orderBy: { tier: "asc" },
    include: { _count: { select: { subscriptions: { where: inEffect() } } } },
  });

const auditPlan = (ctx: AdminContext, verb: string, name: string, tx: Parameters<typeof audit>[0]) =>
  audit(tx, { actorId: ctx.userId, action: `plan.${verb}`, message: `Plan ${name} was ${verb}` });

/** Adds a plan. @throws 409 when the name is taken. */
export async function createPlan(ctx: AdminContext, data: z.output<typeof planSchema>) {
  return db.$transaction(async (tx) => {
    const plan = await tx.plan.create({ data });
    await auditPlan(ctx, "created", plan.name, tx);
    return plan;
  });
}

/** Edits a plan. New limits apply to its subscribers at once. */
export async function updatePlan(ctx: AdminContext, id: string, data: z.output<typeof planSchema>) {
  return db.$transaction(async (tx) => {
    const [previous] = await tx.$queryRaw<
      { maxMembers: number }[]
    >`SELECT "maxMembers" FROM "Plan" WHERE id = ${id} FOR UPDATE`;
    if (!previous) throw notFound("Plan");
    if (data.maxMembers < previous.maxMembers) {
      const now = new Date().toISOString();
      const [blocked] = await tx.$queryRaw<{ blocked: number }[]>`
        SELECT 1 AS blocked FROM "Subscription" AS s
        WHERE s."planId" = ${id} AND s.status = 'ACTIVE' AND s."startsAt" > (${now}::timestamptz AT TIME ZONE 'UTC')
          AND ${data.maxMembers} < (
            (SELECT count(*) FROM "Membership" AS m WHERE m."organizationId" = s."organizationId" AND m.status = 'ACTIVE')
            + (SELECT count(*) FROM "Invitation" AS i WHERE i."organizationId" = s."organizationId"
              AND i."expiresAt" > (${now}::timestamptz AT TIME ZONE 'UTC'))
          )
        LIMIT 1`;
      if (blocked)
        throw conflict(
          "The new limit is below the seats in use by an organization scheduled to move to this plan.",
          "PLAN_LIMIT_BLOCKED",
        );
    }
    const plan = await tx.plan.update({ where: { id }, data });
    await auditPlan(ctx, "updated", plan.name, tx);
    return plan;
  });
}

/** Offers or withdraws a plan. Current subscribers keep it. */
export async function setPlanActive(ctx: AdminContext, id: string, isActive: boolean) {
  return db.$transaction(async (tx) => {
    const plan = await tx.plan.update({ where: { id }, data: { isActive } });
    await auditPlan(ctx, isActive ? "activated" : "deactivated", plan.name, tx);
    return plan;
  });
}

/** Every payment on the platform, newest first. */
export async function listAllPayments({ status, ...paging }: Paging & { status?: PaymentStatus }) {
  const where = { status };
  const [items, total] = await Promise.all([
    db.payment.findMany({
      where,
      ...paged(paging),
      orderBy: { createdAt: "desc" },
      include: { ...orgName, ...planName },
    }),
    db.payment.count({ where }),
  ]);
  return { items, total };
}

/** Every subscription on the platform, newest first. */
export async function listAllSubscriptions(paging: Paging) {
  const [items, total] = await Promise.all([
    db.subscription.findMany({
      ...paged(paging),
      orderBy: { createdAt: "desc" },
      include: { ...orgName, ...planName },
    }),
    db.subscription.count(),
  ]);
  return { items, total };
}
