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
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
      <div className="min-w-0 space-y-1.5">
        <h1 className="text-[29px] leading-tight font-semibold tracking-tight wrap-anywhere sm:text-[34px]">{title}</h1>
        {description && <p className="text-ink-2">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card mb-5 overflow-hidden">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
        <h2 className="text-base font-semibold tracking-tight wrap-anywhere">{title}</h2>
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
  <div className="flex flex-col items-start gap-3 border-t border-line bg-page/60 px-4 py-6 text-ink-2 sm:px-5">
    {children}
  </div>
);

const TONES: Record<string, string> = {
  ACTIVE: "bg-good-soft text-good",
  PAID: "bg-good-soft text-good",
  DONE: "bg-good-soft text-good",
  SUSPENDED: "bg-danger-soft text-danger",
  FAILED: "bg-danger-soft text-danger",
  EXPIRED: "bg-danger-soft text-danger",
  DISABLED: "bg-danger-soft text-danger",
  SCHEDULED: "bg-warn-soft text-warn",
  CREATED: "bg-warn-soft text-warn",
  INVITED: "bg-warn-soft text-warn",
  IN_PROGRESS: "bg-warn-soft text-warn",
};
const LABELS: Record<string, string> = { CREATED: "Awaiting payment", TODO: "To do" };

export function Badge({ status }: { status: string }) {
  const text = LABELS[status] ?? status[0] + status.slice(1).toLowerCase().replace("_", " ");
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-tight font-medium whitespace-nowrap ${TONES[status] ?? "bg-sunken text-ink-2"}`}
    >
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

export const Avatar = ({ name }: { name: string }) => (
  <span
    aria-hidden
    className="inline-grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-[11px] font-semibold text-brand-deep"
  >
    {initials(name)}
  </span>
);

/** The share of a plan's seats in use. */
export function SeatMeter({ used, max }: { used: number; max: number }) {
  return (
    <div
      role="img"
      aria-label={`${used} of ${max} seats used`}
      className="h-1.5 overflow-hidden rounded-full bg-sunken"
    >
      <div
        aria-hidden
        className="h-full rounded-full bg-brand"
        style={{ width: `${Math.min(100, (used / Math.max(1, max)) * 100)}%` }}
      />
    </div>
  );
}

/** A thin bar of how full an organization is. */
export const Occupancy = ({ used, max }: { used: number; max: number }) => (
  <span className="flex items-center gap-3">
    <span aria-hidden className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-line">
      <span
        className="block h-full rounded-full bg-brand"
        style={{ width: `${Math.min(100, (used / Math.max(1, max)) * 100)}%` }}
      />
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
      <div key={day} className="border-t border-line px-4 py-3 sm:px-5">
        <h3 className="mb-2 text-xs font-medium text-ink-3">{day}</h3>
        <ul className="space-y-2.5">
          {entries.map((a) => (
            <li key={a.id} className="flex items-baseline gap-2.5 sm:gap-3">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-brand/55" />
              <time dateTime={a.createdAt.toISOString()} className="num min-w-14 shrink-0 text-xs text-ink-3">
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
  pageParam = "page",
  label = "Pages",
}: {
  page: number;
  total: number;
  size: number;
  query: Record<string, string | number | undefined>;
  pageParam?: string;
  label?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (p: number) => {
    const entries = Object.entries({ ...query, [pageParam]: p }).flatMap(([k, v]) => (v ? [[k, String(v)]] : []));
    return `?${new URLSearchParams(entries)}`;
  };
  if (pages === 1 && page === 1) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-between border-t border-line px-4 py-3 text-ink-2">
      <span>
        Page {page} of {pages}
      </span>
      <span className="flex gap-4">
        {page > 1 && (
          <Link className="btn-link" href={href(Math.min(page - 1, pages))}>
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
