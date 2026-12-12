import Link from "next/link";
import { Children, cloneElement, type ReactElement, type ReactNode } from "react";
import { date, time } from "@/lib/format";

/** Four seats, one still open. */
export const Mark = ({ dark = false }: { dark?: boolean }) => (
  <span aria-hidden className="grid shrink-0 grid-cols-2 gap-[3px]">
    {[0, 1, 2, 3].map((i) => (
      <i
        key={i}
        className={`h-3 w-[11px] rounded-t-[5px] rounded-b-[2px] ${i === 3 ? "bg-seat" : dark ? "bg-white" : "bg-ink"}`}
      />
    ))}
  </span>
);

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-[28px] leading-9">{title}</h1>
        {description && <p className="text-ink-2">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex min-h-14 items-center justify-between gap-4 px-5 py-2">
        <h2 className="text-base">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

type Row = ReactElement<{ children: ReactNode }>;

/** Rows of plain <tr> and <td>. Each cell is given its heading, which the phone layout shows beside it. */
export function Table({ head, children, empty }: { head: string[]; children: Row[]; empty: ReactNode }) {
  if (children.length === 0) return <Empty>{empty}</Empty>;
  const rows = children.map((row) =>
    cloneElement(row, {
      children: Children.map(row.props.children, (cell, i) =>
        cloneElement(cell as ReactElement<{ "data-label"?: string }>, { "data-label": head[i] || undefined }),
      ),
    }),
  );
  return (
    <div className="relative overflow-x-auto border-t border-line">
      <table className="table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-start gap-4 border-t border-line px-5 py-10 text-ink-2">{children}</div>
);

const TONES: Record<string, string> = {
  ACTIVE: "text-good",
  PAID: "text-good",
  DONE: "text-good",
  SUSPENDED: "text-danger",
  FAILED: "text-danger",
  EXPIRED: "text-danger",
  DISABLED: "text-danger",
  SCHEDULED: "text-warn",
  CREATED: "text-warn",
  INVITED: "text-warn",
  IN_PROGRESS: "text-warn",
};
const LABELS: Record<string, string> = { CREATED: "Awaiting payment", TODO: "To do" };

export function Badge({ status }: { status: string }) {
  const text = LABELS[status] ?? status[0] + status.slice(1).toLowerCase().replace("_", " ");
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap ${TONES[status] ?? "text-ink-3"}`}>
      <i aria-hidden className="size-1.5 rounded-full bg-current" />
      {text}
    </span>
  );
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** The person's seat, next to their name. */
export const Avatar = ({ name }: { name: string }) => (
  <span aria-hidden className="seat seat-sm">
    {initials(name)}
  </span>
);

/** Every seat in the plan: people, held invitations, then the open ones. Meant for a dark panel. */
export function SeatPlan({
  people,
  used,
  max,
  inviteHref,
}: {
  people: { name: string; isInvite?: boolean }[];
  used: number;
  max: number;
  inviteHref?: string;
}) {
  // Team members can't see the list of people, so their taken seats have no names.
  const hidden = Math.max(0, used - people.length);
  const open = Math.max(0, Math.min(max, 60) - used);
  return (
    <ul aria-label="Seats" className={`flex flex-wrap gap-3 ${max <= 20 ? "seats-lg" : ""}`}>
      {people.map((p, i) => (
        <li
          key={i}
          title={p.isInvite ? `${p.name}, invited` : p.name}
          className={`seat ${p.isInvite ? "seat-held" : ""}`}
        >
          <span aria-hidden>{initials(p.name)}</span>
          <span className="sr-only">
            {p.name}
            {p.isInvite && ", invited"}
          </span>
        </li>
      ))}
      {Array.from({ length: hidden }, (_, i) => (
        <li key={`h${i}`} aria-hidden className="seat" />
      ))}
      {Array.from({ length: open }, (_, i) =>
        i === 0 && inviteHref ? (
          <li key="invite">
            <Link
              href={inviteHref}
              aria-label="Invite someone to an open seat"
              className="seat seat-open text-base transition-colors hover:border-seat hover:text-seat focus-visible:outline-white"
            >
              +
            </Link>
          </li>
        ) : (
          <li key={i} aria-hidden className="seat seat-open" />
        ),
      )}
    </ul>
  );
}

/** The same seats, small, for showing how a team fits a plan. */
export function SeatMeter({ used, max }: { used: number; max: number }) {
  return (
    <div role="img" aria-label={`${used} of ${max} seats used`} className="flex flex-wrap gap-1">
      {Array.from({ length: Math.min(max, 60) }, (_, i) => (
        <i
          key={i}
          className={`h-3 w-[11px] rounded-t-[5px] rounded-b-[2px] ${i < used ? "bg-seat" : "border border-[#b5b5b5]"}`}
        />
      ))}
    </div>
  );
}

/** A thin bar of how full an organization is. */
export const Occupancy = ({ used, max }: { used: number; max: number }) => (
  <span className="flex items-center gap-3">
    <span aria-hidden className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-line">
      <span className="block h-full bg-seat" style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
    </span>
    <span className="num whitespace-nowrap text-ink-2">
      {used} of {max}
    </span>
  </span>
);

/** Newest first, under a heading for each day. */
export function ActivityList({
  items,
}: {
  items: { id: string; message: string; createdAt: Date; organization?: { name: string } | null }[];
}) {
  if (items.length === 0) return <Empty>Nothing has happened yet</Empty>;
  return Array.from(
    Map.groupBy(items, (a) => date(a.createdAt)),
    ([day, entries]) => (
      <div key={day} className="border-t border-line px-5 py-4">
        <h3 className="mb-2 text-[13px] font-normal text-ink-3">{day}</h3>
        <ul className="space-y-2">
          {entries.map((a) => (
            <li key={a.id} className="flex items-baseline gap-4">
              <time dateTime={a.createdAt.toISOString()} className="num w-16 shrink-0 text-[13px] text-ink-3">
                {time(a.createdAt)}
              </time>
              <span className="min-w-0 wrap-anywhere">
                {a.message}
                {a.organization && <span className="text-ink-3">, {a.organization.name}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    ),
  );
}

/** Labelled facts in a row. Anything not filled in yet is left out. */
export function Facts({ items }: { items: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-4 px-5 pb-5">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-ink-3">{label}</dt>
            <dd className="mt-1 wrap-anywhere">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Previous/next links that keep the current filters. */
export function Pager({
  page,
  total,
  size,
  query,
}: {
  page: number;
  total: number;
  size: number;
  query: Record<string, string | number | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (p: number) => {
    const entries = Object.entries({ ...query, page: p }).flatMap(([k, v]) => (v ? [[k, String(v)]] : []));
    return `?${new URLSearchParams(entries)}`;
  };
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between border-t border-line px-4 py-3 text-ink-2">
      <span>
        Page {page} of {pages}
      </span>
      <span className="flex gap-4">
        {page > 1 && (
          <Link className="btn-link" href={href(page - 1)}>
            Previous
          </Link>
        )}
        {page < pages && (
          <Link className="btn-link" href={href(page + 1)}>
            Next
          </Link>
        )}
      </span>
    </nav>
  );
}

export const Skeleton = () => (
  <div role="status" className="space-y-4">
    <span className="sr-only">Loading</span>
    <div className="h-8 w-48 rounded-lg bg-sunken" />
    <div className="h-28 rounded-xl bg-sunken" />
    <div className="h-64 rounded-xl bg-sunken" />
  </div>
);
