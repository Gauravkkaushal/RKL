import "server-only";
import type { z } from "zod";
import { can } from "@/lib/permissions";
import type { orgUpdateSchema } from "@/lib/schemas";
import { audit } from "../audit";
import { db, type Prisma } from "../db";
import type { OrgContext } from "../session";
import { seatCounts } from "./subscriptions";

const withActor = { actor: { select: { name: true } } };
const logOrder = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.AuditLogOrderByWithRelationInput[];

/** What the dashboard shows for the caller's organization. */
export async function dashboard(ctx: OrgContext) {
  const { organizationId, organization, subscription } = ctx;
  const [seats, activity] = await Promise.all([
    seatCounts(organizationId),
    db.auditLog.findMany({
      // Team members see only their own actions, not billing or admin activity.
      where: { organizationId, ...(!can(ctx.role, "team:read") && { actorId: ctx.userId }) },
      orderBy: logOrder,
      take: 6,
      include: withActor,
    }),
  ]);
  return { organization, subscription, memberCount: seats.members, seatsUsed: seats.used, activity };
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

/** A page of the organization's audit log, newest first. */
export async function activityLog(ctx: OrgContext, paging: { skip: number; take: number }) {
  const where = { organizationId: ctx.organizationId };
  const [items, total] = await db.$transaction(
    [db.auditLog.findMany({ where, orderBy: logOrder, include: withActor, ...paging }), db.auditLog.count({ where })],
    { isolationLevel: "RepeatableRead" },
  );
  return { items, total };
}

/** Streams the whole audit log in bounded batches. */
export function activityCsv(ctx: OrgContext) {
  // The leading quote stops a spreadsheet from running user text that looks like a formula.
  const cell = (v: string) => `"${v.replace(/^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/, "'$&").replaceAll('"', '""')}"`;
  const encoder = new TextEncoder();
  const batchSize = 500;
  let cursor: { createdAt: Date; id: string } | undefined;
  let cancelled = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("Time,Actor,Action,Details"));
    },
    async pull(controller) {
      const items = await db.auditLog.findMany({
        where: {
          organizationId: ctx.organizationId,
          ...(cursor && {
            createdAt: { lte: cursor.createdAt },
            OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }],
          }),
        },
        orderBy: logOrder,
        take: batchSize,
        include: withActor,
      });
      if (cancelled) return;
      if (items.length) {
        const rows = items.map((a) =>
          [a.createdAt.toISOString(), a.actor?.name ?? "System", a.action, a.message].map(cell).join(","),
        );
        controller.enqueue(encoder.encode(`\r\n${rows.join("\r\n")}`));
        cursor = items.at(-1);
      }
      if (items.length < batchSize) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
}
