"use client";

import { useState } from "react";
import { Dialog, useAction } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/ui";

type Person = { id: string; name: string; email: string };
type Assignee = { id: string | null; name: string; email?: string };

const unassigned = { id: null, name: "Unassigned" };

function AssigneeIcon({ name }: { name?: string }) {
  return name ? (
    <Avatar name={name} />
  ) : (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-3">
      <Icon name="none" />
    </span>
  );
}

function AssigneeOptions({
  people,
  currentId,
  pending,
  assign,
}: {
  people: Person[];
  currentId: string | null;
  pending: boolean;
  assign: (person: Assignee) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = people.filter(
    ({ name, email }) => name.toLowerCase().includes(query) || email.toLowerCase().includes(query),
  );
  const options: Assignee[] = [unassigned, ...matches];

  return (
    <>
      <label className="block font-medium">
        Search team members
        <input
          type="search"
          className="input mt-1.5 font-normal"
          placeholder="Name or email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
          ref={(input) => input?.setAttribute("autofocus", "")}
        />
      </label>
      <ul aria-busy={pending} className="mt-3 max-h-64 space-y-1 overflow-y-auto px-1 py-1">
        {options.map((person) => {
          const selected = person.id === currentId;
          return (
            <li key={person.id ?? "unassigned"}>
              <button
                type="button"
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${selected ? "bg-brand-soft text-brand-deep" : "hover:bg-sunken"}`}
                disabled={pending || selected}
                onClick={() => assign(person)}
              >
                <AssigneeIcon name={person.id ? person.name : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium wrap-anywhere">{person.name}</span>
                  {person.email && <span className="block text-xs wrap-anywhere text-ink-3">{person.email}</span>}
                </span>
                {selected && (
                  <>
                    <Icon name="check" />
                    <span className="sr-only">Current assignee</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className="empty:hidden mt-2 px-1 text-ink-3">
        {pending ? "Updating assignee…" : matches.length === 0 && "No matching team members"}
      </p>
    </>
  );
}

export function TaskAssigneePicker({
  id,
  title,
  assigneeId,
  assigneeName,
  people,
}: {
  id: string;
  title: string;
  assigneeId: string | null;
  assigneeName?: string;
  people: Person[];
}) {
  const { run, pending } = useAction();

  return (
    <Dialog
      className="btn btn-secondary min-w-0 max-w-full justify-start px-2 py-1"
      disabled={pending}
      title={`Assign task · ${title}`}
      label={
        <>
          <AssigneeIcon name={assigneeName} />
          <span className="sr-only">Change assignee for {title}: </span>
          <span className="min-w-0 truncate">{assigneeName ?? unassigned.name}</span>
        </>
      }
    >
      {(close) => (
        <AssigneeOptions
          people={people}
          currentId={assigneeId}
          pending={pending}
          assign={(person) =>
            run(
              "PATCH",
              `/api/tasks/${id}`,
              { assigneeId: person.id },
              person.id ? "Task assigned" : "Task unassigned",
            ).then(close)
          }
        />
      )}
    </Dialog>
  );
}
