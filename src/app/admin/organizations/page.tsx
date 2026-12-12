import Link from "next/link";
import { Badge, Occupancy, PageHeader, Pager, Section, Table } from "@/components/ui";
import { date } from "@/lib/format";
import { orgFilterSchema } from "@/lib/schemas";
import { listOrganizations, listPlans } from "@/server/services/admin";
import { adminPage } from "@/server/session";

export default async function Organizations({ searchParams }: PageProps<"/admin/organizations">) {
  await adminPage();
  const filter = orgFilterSchema.parse(await searchParams);
  const [{ items, total }, plans] = await Promise.all([listOrganizations(filter), listPlans()]);
  return (
    <>
      <PageHeader title="Organizations" />
      <form className="mb-6 flex flex-wrap items-end gap-4">
        <label className="min-w-48 flex-1 font-medium">
          Search
          <input
            className="input mt-1.5 font-normal"
            type="search"
            name="q"
            placeholder="Name or member email"
            defaultValue={filter.q}
          />
        </label>
        <label className="font-medium">
          Status
          <select className="input mt-1.5 font-normal" name="status" defaultValue={filter.status ?? ""}>
            <option value="">Any</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
        <label className="font-medium">
          Plan
          <select className="input mt-1.5 font-normal" name="planId" defaultValue={filter.planId ?? ""}>
            <option value="">Any</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-secondary">Apply</button>
      </form>
      <Section title={`${total} ${total === 1 ? "organization" : "organizations"}`}>
        <Table
          head={["Name", "Plan", "Seats used", "Registered", "Status"]}
          empty={
            <>
              No organizations match these filters.{" "}
              <Link className="btn btn-secondary" href="/admin/organizations">
                Clear filters
              </Link>
            </>
          }
        >
          {items.map((o) => (
            <tr key={o.id}>
              <td>
                <Link className="btn-link" href={`/admin/organizations/${o.id}`}>
                  {o.name}
                </Link>
              </td>
              <td>{o.subscriptions[0]?.plan.name ?? <span className="text-ink-3">Expired</span>}</td>
              <td>
                {o.subscriptions[0] ? (
                  <Occupancy used={o.seatsUsed} max={o.subscriptions[0].plan.maxMembers} />
                ) : (
                  o.seatsUsed
                )}
              </td>
              <td className="whitespace-nowrap">{date(o.createdAt)}</td>
              <td>
                <Badge status={o.status} />
              </td>
            </tr>
          ))}
        </Table>
        <Pager page={filter.page} total={total} size={filter.pageSize} query={filter} />
      </Section>
    </>
  );
}
