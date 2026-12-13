import Link from "next/link";
import { Icon } from "@/components/icons";
import { ActivityList, Badge, Occupancy, PageHeader, Section } from "@/components/ui";
import { money } from "@/lib/format";
import { listOrganizations, platformOverview } from "@/server/services/admin";
import { adminPage } from "@/server/session";

const total = (rows: { currency: string; amount: number }[]) =>
  (rows.length ? rows : [{ currency: "INR", amount: 0 }]).map((r) => money(r.amount, r.currency)).join(" + ");

export default async function Overview() {
  await adminPage();
  const [o, { items: organizations }] = await Promise.all([
    platformOverview(),
    listOrganizations({ page: 1, pageSize: 20 }),
  ]);
  const counts = [
    ["Organizations", o.organizations],
    ["Active organizations", o.active],
    ["Suspended", o.suspended],
    ["Users", o.users],
    ["Active subscriptions", o.activeSubscriptions],
  ];
  return (
    <>
      <PageHeader title="Platform overview" />
      <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className="plan-surface rounded-xl p-5 text-white">
          <h2 className="inline-flex items-center gap-2 text-xs font-medium text-white/85">
            <Icon name="billing" /> Revenue
          </h2>
          <p className="num mt-2 text-3xl font-semibold tracking-tight wrap-anywhere">{total(o.revenue)}</p>
          <p className="num mt-2 text-xs text-white/85">{total(o.monthRevenue)} in the last 30 days</p>
        </section>
        <dl className="card grid grid-cols-2 gap-x-4 gap-y-3 p-4 sm:grid-cols-3 sm:p-5">
          {counts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-ink-3">{label}</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="grid items-start gap-x-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Section
          title="Newest organizations"
          action={
            <Link className="btn-link" href="/admin/organizations">
              All organizations
            </Link>
          }
        >
          <ul>
            {organizations.slice(0, 6).map(({ id, name, status, seatsUsed, subscriptions: [current] }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-5 py-3"
              >
                <p className="min-w-0">
                  <Link className="btn-link" href={`/admin/organizations/${id}`}>
                    {name}
                  </Link>
                  <span className="block text-[13px] text-ink-3">
                    {current ? `${current.plan.name} plan` : "No active plan"}
                  </span>
                </p>
                {status === "SUSPENDED" ? (
                  <Badge status={status} />
                ) : (
                  current && <Occupancy used={seatsUsed} max={current.plan.maxMembers} />
                )}
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Recent activity">
          <ActivityList items={o.activity} />
        </Section>
      </div>
    </>
  );
}
