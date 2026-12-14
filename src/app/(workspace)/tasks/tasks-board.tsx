"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { useOptimistic, useState, useTransition } from "react";
import { ConfirmButton, useAction } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Avatar, Badge } from "@/components/ui";
import type { TaskStatus } from "@/generated/prisma/enums";
import { TASK_STATUSES } from "@/lib/format";
import { TaskAssigneePicker } from "./task-assignee";
import { TaskDialog, TaskStatusSelect } from "./task-forms";

type Person = { id: string; name: string; email: string };
type BoardTask = {
  id: string;
  title: string;
  status: TaskStatus;
  assigneeId: string | null;
  assignee: { user: { name: string } } | null;
  addedOn: string;
};
type CardControls = {
  people: Person[];
  canMove: boolean;
  canEdit: boolean;
  saving: boolean;
  onMove: (task: BoardTask, status: TaskStatus) => void;
};

const statuses: TaskStatus[] = ["TODO", "IN_PROGRESS", "DONE"];
const taskStatus = (value: unknown) => statuses.find((status) => status === value);

const detectColumn: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCenter(args);

const columnCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  const previous = event.code === "ArrowLeft" || event.code === "ArrowUp";
  const next = event.code === "ArrowRight" || event.code === "ArrowDown";
  if (!previous && !next) return;

  event.preventDefault();
  const current = taskStatus(context.over?.id) ?? taskStatus(context.active?.data.current?.status);
  if (!current || !context.collisionRect) return;

  const target = statuses[statuses.indexOf(current) + (previous ? -1 : 1)];
  const rect = target && context.droppableRects.get(target);
  if (!rect) return;

  return {
    x: rect.left + (rect.width - context.collisionRect.width) / 2,
    y: rect.top + (rect.height - context.collisionRect.height) / 2,
  };
};

function TaskCard({ task, people, canMove, canEdit, saving, onMove }: CardControls & { task: BoardTask }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    disabled: !canMove || saving,
    data: { status: task.status },
  });
  const assigneeName = task.assignee?.user.name;

  return (
    <li ref={setNodeRef} className={`card p-3.5 ${isDragging ? "opacity-40" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-[15px] wrap-anywhere">{task.title}</h3>
        {canMove && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Move task: ${task.title}`}
            disabled={saving}
            className="-mt-1 grid size-10 shrink-0 touch-none cursor-grab place-items-center rounded-lg text-ink-3 hover:bg-sunken active:cursor-grabbing lg:size-8"
          >
            <Icon name="grip" />
          </button>
        )}
      </div>
      <div className="mt-3">
        {canEdit ? (
          <TaskAssigneePicker
            id={task.id}
            title={task.title}
            assigneeId={task.assigneeId}
            assigneeName={assigneeName}
            people={people}
          />
        ) : (
          <p className="flex min-h-8 items-center gap-2.5 text-[13px] wrap-anywhere">
            {assigneeName && <Avatar name={assigneeName} />}
            {assigneeName ?? "Unassigned"}
          </p>
        )}
        <p className="mt-1 text-xs text-ink-3">Added {task.addedOn}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {canMove ? (
          <TaskStatusSelect
            title={task.title}
            status={task.status}
            disabled={saving}
            onChange={(status) => onMove(task, status)}
          />
        ) : (
          <Badge status={task.status} />
        )}
        {canEdit && (
          <div className="flex gap-4">
            <TaskDialog people={people} task={task} />
            <ConfirmButton
              label="Delete"
              method="DELETE"
              path={`/api/tasks/${task.id}`}
              title="Delete this task"
              message={`"${task.title}" will be deleted for everyone. This can't be undone.`}
              success="Task deleted"
            />
          </div>
        )}
      </div>
    </li>
  );
}

function TaskColumn({ status, tasks, ...cardProps }: CardControls & { status: TaskStatus; tasks: BoardTask[] }) {
  const { isOver, setNodeRef } = useDroppable({ id: status, disabled: !cardProps.canMove });

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={status}
      className={`min-h-28 min-w-0 rounded-xl border p-3 ${isOver ? "border-brand bg-brand-soft" : "border-line bg-page"}`}
    >
      <h2 id={status} className="flex items-center justify-between gap-2 px-1 pb-2.5 text-sm font-semibold">
        {TASK_STATUSES[status]}
        <span
          aria-label={`${tasks.length} tasks on this page`}
          className="num rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-ink-3"
        >
          {tasks.length}
        </span>
      </h2>
      {tasks.length === 0 && <p className="px-2 pb-3 text-ink-3">No tasks here</p>}
      <ul className="space-y-2">
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} {...cardProps} />
        ))}
      </ul>
    </section>
  );
}

export function TasksBoard({
  tasks,
  people,
  canMove,
  canEdit,
}: {
  tasks: BoardTask[];
  people: Person[];
  canMove: boolean;
  canEdit: boolean;
}) {
  const { run, pending } = useAction();
  const [moving, startMove] = useTransition();
  const [draggedId, setDraggedId] = useState<UniqueIdentifier | null>(null);
  const [boardTasks, moveOnBoard] = useOptimistic(tasks, (current, move: { id: string; status: TaskStatus }) =>
    current.map((task) => (task.id === move.id ? { ...task, status: move.status } : task)),
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnCoordinates }),
  );
  const saving = moving || pending;
  const dragged = boardTasks.find((task) => task.id === draggedId);

  function moveTask(task: BoardTask, status: TaskStatus) {
    if (!canMove || saving || task.status === status) return;
    startMove(async () => {
      moveOnBoard({ id: task.id, status });
      await run("PATCH", `/api/tasks/${task.id}`, { status }, `Task moved to ${TASK_STATUSES[status]}`);
    });
  }

  function dropTask({ active, over }: DragEndEvent) {
    setDraggedId(null);
    const task = boardTasks.find((item) => item.id === active.id);
    const status = taskStatus(over?.id);
    if (task && status) moveTask(task, status);
  }

  return (
    <DndContext
      id="tasks-board"
      sensors={sensors}
      collisionDetection={detectColumn}
      onDragStart={({ active }) => setDraggedId(active.id)}
      onDragCancel={() => setDraggedId(null)}
      onDragEnd={dropTask}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            "Press Space or Enter to pick up a task. Use the arrow keys to change columns, Space or Enter to drop, or Escape to cancel.",
        },
        announcements: {
          onDragStart: () => "Task picked up.",
          onDragOver: ({ over }) => {
            const status = taskStatus(over?.id);
            return status ? `Over ${TASK_STATUSES[status]}.` : "Outside the task columns.";
          },
          onDragEnd: () => "Task released.",
          onDragCancel: () => "Task move cancelled.",
        },
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3" aria-busy={saving}>
        {statuses.map((status) => (
          <TaskColumn
            key={status}
            status={status}
            tasks={boardTasks.filter((task) => task.status === status)}
            people={people}
            canMove={canMove}
            canEdit={canEdit}
            saving={saving}
            onMove={moveTask}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div aria-hidden="true" className="card p-3.5 shadow-xl">
            <span className="font-medium wrap-anywhere">{dragged.title}</span>
            <p className="mt-1 text-xs text-ink-3">{dragged.assignee?.user.name ?? "Unassigned"}</p>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
