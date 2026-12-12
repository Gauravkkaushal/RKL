import { Avatar, Badge, PageHeader } from "@/components/ui";
import { ConfirmButton } from "@/components/dialog";
import { TASK_STATUSES, date } from "@/lib/format";
import { can } from "@/lib/permissions";
import { listTasks } from "@/server/services/tasks";
import { listMembers } from "@/server/services/team";
import { orgPage } from "@/server/session";
import { TaskDialog, TaskStatusSelect } from "./task-forms";

export default async function Tasks() {
  const ctx = await orgPage("task:read");
  const canManage = can(ctx.role, "task:manage");
  const isActive = !!ctx.subscription;
  const [tasks, members] = await Promise.all([listTasks(ctx), canManage ? listMembers(ctx.organizationId) : []]);
  const people = members.filter((m) => m.status === "ACTIVE").map((m) => ({ id: m.userId, name: m.user.name }));

  return (
    <>
      <PageHeader
        title="Tasks"
        description={canManage ? "Everything your team is working on" : "Work assigned to you"}
        action={canManage && isActive && tasks.length > 0 && <TaskDialog people={people} />}
      />
      {tasks.length === 0 && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-5 text-ink-2">
          {canManage
            ? "No tasks yet. Add the first one so your team knows what to work on."
            : "Nothing is assigned to you yet. Your tasks appear here."}
          {canManage && isActive && <TaskDialog people={people} />}
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        {Object.entries(TASK_STATUSES).map(([status, label]) => {
          const column = tasks.filter((t) => t.status === status);
          return (
            <section key={status} aria-labelledby={status} className="rounded-xl bg-sunken p-3">
              <h2 id={status} className="flex justify-between px-2 pt-1 pb-3">
                {label}
                <span className="num font-normal text-ink-3">{column.length}</span>
              </h2>
              {column.length === 0 && <p className="px-2 pb-3 text-ink-3">No tasks here</p>}
              <ul className="space-y-2">
                {column.map((t) => (
                  <li key={t.id} className="card p-4">
                    <h3 className="text-[15px] wrap-anywhere">{t.title}</h3>
                    <div className="mt-3 flex items-center gap-3">
                      {t.assignee && <Avatar name={t.assignee.user.name} />}
                      <p className="min-w-0 text-[13px]">
                        {t.assignee?.user.name ?? "Nobody assigned"}
                        <span className="block text-ink-3">Added {date(t.createdAt)}</span>
                      </p>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      {isActive ? (
                        <TaskStatusSelect id={t.id} title={t.title} status={t.status} />
                      ) : (
                        <Badge status={t.status} />
                      )}
                      {canManage && isActive && (
                        <div className="flex gap-4">
                          <TaskDialog people={people} task={t} />
                          <ConfirmButton
                            label="Delete"
                            method="DELETE"
                            path={`/api/tasks/${t.id}`}
                            title="Delete this task"
                            message={`"${t.title}" will be deleted for everyone. This can't be undone.`}
                            success="Task deleted"
                          />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
