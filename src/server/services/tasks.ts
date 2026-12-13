import "server-only";
import type { z } from "zod";
import { can } from "@/lib/permissions";
import type { taskSchema, taskUpdateSchema } from "@/lib/schemas";
import { db, type Prisma } from "../db";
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

async function assertAssignable(ctx: OrgContext, userId: string | null | undefined) {
  if (!userId) return;
  const member = await db.membership.findFirst({
    where: { organizationId: ctx.organizationId, userId, status: "ACTIVE" },
  });
  if (!member) throw new AppError(422, "INVALID_ASSIGNEE", "Choose an active member of your team.");
}

/** Adds a task. @throws 422 when the assignee isn't on the team. */
export async function createTask(ctx: OrgContext, input: z.output<typeof taskSchema>) {
  await assertAssignable(ctx, input.assigneeId);
  return db.task.create({ data: { ...input, organizationId: ctx.organizationId } });
}

/** Edits a task. A team member may only change the status of their own. */
export async function updateTask(ctx: OrgContext, id: string, input: z.output<typeof taskUpdateSchema>) {
  if (!can(ctx.role, "task:manage") && (input.title !== undefined || input.assigneeId !== undefined))
    throw forbidden("You can only change a task's status.");
  await assertAssignable(ctx, input.assigneeId);
  const { count } = await db.task.updateMany({ where: { id, ...visibleTo(ctx) }, data: input });
  if (!count) throw notFound("Task");
}

/** Deletes a task. @throws 404 for another organization's task. */
export async function deleteTask(ctx: OrgContext, id: string) {
  const { count } = await db.task.deleteMany({ where: { id, organizationId: ctx.organizationId } });
  if (!count) throw notFound("Task");
}
