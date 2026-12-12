import Link from "next/link";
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
      <section className="card mb-6 overflow-hidden">
        <div className="p-6">
          <h2 className="font-normal text-ink-2">Revenue</h2>
          <p className="num mt-2 text-4xl wrap-anywhere">{total(o.revenue)}</p>
          <p className="num mt-2 text-ink-2">{total(o.monthRevenue)} in the last 30 days</p>
        </div>
        <dl className="flex flex-wrap gap-x-12 gap-y-4 border-t border-line px-6 py-4">
          {counts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] text-ink-3">{label}</dt>
              <dd className="num mt-1 text-lg">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="grid items-start gap-x-6 lg:grid-cols-2">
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
