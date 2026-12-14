import "server-only";
import type { z } from "zod";
import { can } from "@/lib/permissions";
import type { taskSchema, taskUpdateSchema } from "@/lib/schemas";
import { db, lockOrg, type Prisma, type Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import type { OrgContext } from "../session";

/** Admins and managers see every task in their organization; team members only their own. */
const visibleTo = (ctx: OrgContext) => ({
  organizationId: ctx.organizationId,
  ...(!can(ctx.role, "task:manage") && { assigneeId: ctx.userId }),
});

const taskList = {
  include: { assignee: { select: { user: { select: { name: true } } } } },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
} satisfies Prisma.TaskFindManyArgs;

/** A page of tasks the caller may see. */
export async function listTasks(ctx: OrgContext, paging: { skip: number; take: number }) {
  const where = visibleTo(ctx);
  const [items, total] = await db.$transaction(
    [db.task.findMany({ where, ...taskList, ...paging }), db.task.count({ where })],
    { isolationLevel: "RepeatableRead" },
  );
  return { items, total };
}

export const recentOpenTasks = (ctx: OrgContext) =>
  db.task.findMany({ where: { ...visibleTo(ctx), status: { not: "DONE" } }, ...taskList, take: 5 });

function writeTask<T>(ctx: OrgContext, userId: string | null | undefined, write: (tx: Tx) => Promise<T>) {
  if (!userId) return write(db);
  return db.$transaction(async (tx) => {
    const { organizationId } = ctx;
    // Membership changes take the same lock, so the assignee stays valid through the write.
    await lockOrg(tx, organizationId);
    const member = await tx.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId }, status: "ACTIVE" },
      select: { id: true },
    });
    if (!member) throw new AppError(422, "INVALID_ASSIGNEE", "Choose an active member of your team.");
    return write(tx);
  });
}

/** Adds a task. @throws 422 when the assignee isn't on the team. */
export async function createTask(ctx: OrgContext, input: z.output<typeof taskSchema>) {
  return writeTask(ctx, input.assigneeId, (tx) =>
    tx.task.create({ data: { ...input, organizationId: ctx.organizationId } }),
  );
}

/** Edits a task. A team member may only change the status of their own. */
export async function updateTask(ctx: OrgContext, id: string, input: z.output<typeof taskUpdateSchema>) {
  if (!can(ctx.role, "task:manage") && (input.title !== undefined || input.assigneeId !== undefined))
    throw forbidden("You can only change a task's status.");
  const { count } = await writeTask(ctx, input.assigneeId, (tx) =>
    tx.task.updateMany({ where: { id, ...visibleTo(ctx) }, data: input }),
  );
  if (!count) throw notFound("Task");
}

/** Deletes a task. @throws 404 for another organization's task. */
export async function deleteTask(ctx: OrgContext, id: string) {
  const { count } = await db.task.deleteMany({ where: { id, organizationId: ctx.organizationId } });
  if (!count) throw notFound("Task");
}
