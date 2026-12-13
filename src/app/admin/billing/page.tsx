import Link from "next/link";
import { Badge, PageHeader, Pager, Section, Table } from "@/components/ui";
import { date, dateTime, money, subscriptionState } from "@/lib/format";
import { paymentFilterSchema } from "@/lib/schemas";
import { listAllPayments, listAllSubscriptions } from "@/server/services/admin";
import { adminPage } from "@/server/session";

export default async function AdminBilling({ searchParams }: PageProps<"/admin/billing">) {
  await adminPage();
  const params = await searchParams;
  const filter = paymentFilterSchema.parse(params);
  const showSubscriptions = params.view === "subscriptions";
  const tab = (href: string, label: string, isCurrent: boolean) => (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className="border-b-2 border-transparent py-2 max-md:py-3 text-ink-2 aria-[current]:border-ink aria-[current]:font-medium aria-[current]:text-ink"
    >
      {label}
    </Link>
  );
  return (
    <>
      <PageHeader title="Billing" />
      <nav aria-label="Billing views" className="mb-6 flex gap-6 border-b border-line">
        {tab("/admin/billing", "Payments", !showSubscriptions)}
        {tab("/admin/billing?view=subscriptions", "Subscriptions", showSubscriptions)}
      </nav>
      {showSubscriptions ? <Subscriptions {...filter} /> : <Payments {...filter} />}
    </>
  );
}

async function Payments(filter: Parameters<typeof listAllPayments>[0]) {
  const { items, total } = await listAllPayments(filter);
  return (
    <>
      <form className="mb-6 flex items-end gap-4">
        <label className="font-medium">
          Status
          <select className="input mt-1.5 font-normal" name="status" defaultValue={filter.status ?? ""}>
            <option value="">Any</option>
            <option value="PAID">Paid</option>
            <option value="CREATED">Awaiting payment</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <button className="btn btn-secondary">Apply</button>
      </form>
      <Section title={`${total} ${total === 1 ? "payment" : "payments"}`}>
        <Table
          head={["Date", "Organization", "Plan", "Amount", "Currency", "Status", "Razorpay order and payment"]}
          empty="No payments to show. They appear here when an organization buys a plan."
        >
          {items.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{dateTime(p.paidAt ?? p.createdAt)}</td>
              <td>
                <Link className="btn-link" href={`/admin/organizations/${p.organization.id}`}>
                  {p.organization.name}
                </Link>
              </td>
              <td>{p.plan.name}</td>
              <td className="num whitespace-nowrap">{money(p.amount, p.currency)}</td>
              <td>{p.currency}</td>
              <td>
                <Badge status={p.status} />
                {p.status === "PAID" && p.failureReason && <p className="mt-1 text-xs text-ink-3">{p.failureReason}</p>}
              </td>
              <td className="id">
                {p.razorpayOrderId}
                <br />
                {p.razorpayPaymentId ?? "No payment"}
              </td>
            </tr>
          ))}
        </Table>
        <Pager page={filter.page} total={total} size={filter.pageSize} query={filter} />
      </Section>
    </>
  );
}

async function Subscriptions({ page, pageSize }: Parameters<typeof listAllSubscriptions>[0]) {
  const { items, total } = await listAllSubscriptions({ page, pageSize });
  return (
    <Section title={`${total} ${total === 1 ? "subscription" : "subscriptions"}`}>
      <Table
        head={["Organization", "Plan", "Billing cycle", "Starts", "Ends", "Status"]}
        empty="No subscriptions yet. They appear here when an organization registers."
      >
        {items.map((s) => (
          <tr key={s.id}>
            <td>
              <Link className="btn-link" href={`/admin/organizations/${s.organization.id}`}>
                {s.organization.name}
              </Link>
            </td>
            <td>{s.plan.name}</td>
            <td>{s.billingCycle === "YEARLY" ? "Yearly" : s.billingCycle ? "Monthly" : "Free"}</td>
            <td className="whitespace-nowrap">{date(s.startsAt)}</td>
            <td className="whitespace-nowrap">{s.endsAt ? date(s.endsAt) : "No expiry"}</td>
            <td>
              <Badge status={subscriptionState(s)} />
            </td>
          </tr>
        ))}
      </Table>
      <Pager page={page} total={total} size={pageSize} query={{ view: "subscriptions", pageSize }} />
    </Section>
  );
}
