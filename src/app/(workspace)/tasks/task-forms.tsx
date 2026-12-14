"use client";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/dialog";
import { Field, Form, SelectField, Submit } from "@/components/form";
import { useToast } from "@/components/toast";
import type { TaskStatus } from "@/generated/prisma/enums";
import { TASK_STATUSES } from "@/lib/format";
import { taskSchema, taskUpdateSchema } from "@/lib/schemas";

type Person = { id: string; name: string };
type Task = {
  id: string;
  title: string;
  assigneeId: string | null;
  assignee: { user: { name: string } } | null;
};

export function taskFormPayload(data: FormData, task?: Pick<Task, "assigneeId">) {
  const fields = Object.fromEntries(data);
  if (task && fields.assigneeId === (task.assigneeId ?? "")) delete fields.assigneeId;
  return fields;
}

/** Adds a task, or edits the one given. */
export function TaskDialog({ people, task }: { people: Person[]; task?: Task }) {
  const router = useRouter();
  const toast = useToast();
  const inactiveAssignee = task?.assignee && !people.some((p) => p.id === task.assigneeId) ? task.assignee : null;
  return (
    <Dialog
      label={task ? "Edit" : "Add task"}
      title={task ? "Edit task" : "Add a task"}
      className={task ? "btn-link" : undefined}
    >
      {(close) => (
        <Form
          schema={task ? taskUpdateSchema : taskSchema}
          method={task ? "PATCH" : "POST"}
          path={task ? `/api/tasks/${task.id}` : "/api/tasks"}
          prepare={(data) => taskFormPayload(data, task)}
          onDone={() => {
            close();
            toast(task ? "Task updated" : "Task added");
            router.refresh();
          }}
        >
          <Field name="title" label="Task" defaultValue={task?.title} />
          <SelectField name="assigneeId" label="Assigned to" defaultValue={task?.assigneeId ?? ""}>
            <option value="">Nobody</option>
            {inactiveAssignee && (
              <option value={task?.assigneeId ?? ""}>{inactiveAssignee.user.name} (inactive)</option>
            )}
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <Submit>{task ? "Save changes" : "Add task"}</Submit>
        </Form>
      )}
    </Dialog>
  );
}

export function TaskStatusSelect({
  title,
  status,
  disabled,
  onChange,
}: {
  title: string;
  status: TaskStatus;
  disabled: boolean;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <select
      className="h-8 rounded-lg max-md:h-11 border border-[#8f8f8f] bg-surface px-2"
      aria-label={`Status of ${title}`}
      value={status}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.value as TaskStatus)}
    >
      {Object.entries(TASK_STATUSES).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}
