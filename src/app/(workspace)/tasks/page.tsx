import { PageHeader, Pager } from "@/components/ui";
import { date } from "@/lib/format";
import { can } from "@/lib/permissions";
import { pageSchema, pageWindow } from "@/lib/schemas";
import { listTasks } from "@/server/services/tasks";
import { listMembers } from "@/server/services/team";
import { orgPage } from "@/server/session";
import { TaskDialog } from "./task-forms";
import { TasksBoard } from "./tasks-board";

export default async function Tasks({ searchParams }: PageProps<"/tasks">) {
  const ctx = await orgPage("task:read");
  const canManage = can(ctx.role, "task:manage");
  const isActive = !!ctx.subscription;
  const canEdit = canManage && isActive;
  const paging = pageSchema.parse(await searchParams);
  const [{ items: tasks, total }, members] = await Promise.all([
    listTasks(ctx, pageWindow(paging)),
    canEdit ? listMembers(ctx.organizationId) : [],
  ]);
  const people = members
    .filter((m) => m.status === "ACTIVE")
    .map(({ userId, user }) => ({ id: userId, name: user.name, email: user.email }));

  return (
    <>
      <PageHeader
        title="Tasks"
        description={canManage ? "Everything your team is working on" : "Work assigned to you"}
        action={canEdit && total > 0 && <TaskDialog people={people} />}
      />
      {total === 0 && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-5 text-ink-2">
          {canManage
            ? "No tasks yet. Add the first one so your team knows what to work on."
            : "Nothing is assigned to you yet. Your tasks appear here."}
          {canEdit && <TaskDialog people={people} />}
        </div>
      )}
      <TasksBoard
        tasks={tasks.map(({ id, title, status, assigneeId, assignee, createdAt }) => ({
          id,
          title,
          status,
          assigneeId,
          assignee,
          addedOn: date(createdAt),
        }))}
        people={people}
        canMove={isActive}
        canEdit={canEdit}
      />
      <Pager page={paging.page} total={total} size={paging.pageSize} query={paging} />
    </>
  );
}
