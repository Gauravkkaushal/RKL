import "server-only";
import type { z } from "zod";
import { can } from "@/lib/permissions";
import type { orgUpdateSchema } from "@/lib/schemas";
import { audit } from "../audit";
import { db } from "../db";
import type { OrgContext } from "../session";
import { seatsUsed } from "./subscriptions";

const withActor = { actor: { select: { name: true } } };

/** What the dashboard shows for the caller's organization. */
export async function dashboard(ctx: OrgContext) {
  const { organizationId, organization, subscription } = ctx;
  const [memberCount, seats, activity] = await Promise.all([
    db.membership.count({ where: { organizationId, status: "ACTIVE" } }),
    seatsUsed(organizationId),
    db.auditLog.findMany({
      // Team members see only their own actions, not billing or admin activity.
      where: { organizationId, ...(!can(ctx.role, "team:read") && { actorId: ctx.userId }) },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: withActor,
    }),
  ]);
  return { organization, subscription, memberCount, seatsUsed: seats, activity };
}

/** Saves the organization's own profile. */
export async function updateOrganization(ctx: OrgContext, input: z.output<typeof orgUpdateSchema>) {
  return db.$transaction(async (tx) => {
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "organization.updated",
      message: `${ctx.userName} updated the organization profile`,
    });
    return tx.organization.update({ where: { id: ctx.organizationId }, data: input });
  });
}

/** The organization's audit log, newest first. */
// shortcut: shows the latest 500 entries, add paging when an organization outgrows that
export const activityLog = (ctx: OrgContext) =>
  db.auditLog.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: withActor,
  });

/** The audit log as a spreadsheet file. */
export async function activityCsv(ctx: OrgContext) {
  // The leading quote stops a spreadsheet from running user text that looks like a formula.
  const cell = (v: string) => `"${v.replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const rows = (await activityLog(ctx)).map((a) =>
    [a.createdAt.toISOString(), a.actor?.name ?? "System", a.action, a.message].map(cell).join(","),
  );
  return ["Time,Actor,Action,Details", ...rows].join("\r\n");
}
