import Link from "next/link";
import { ConfirmButton } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Badge, PageHeader, Pager, Section, Table } from "@/components/ui";
import { can } from "@/lib/permissions";
import { date, dateTime, money, subscriptionState } from "@/lib/format";
import { pageSchema, pageWindow } from "@/lib/schemas";
import { listPayments } from "@/server/services/payments";
import { scheduledFreeChange, subscriptionHistory } from "@/server/services/subscriptions";
import { orgPage } from "@/server/session";

const CYCLES = { MONTHLY: "Monthly", YEARLY: "Yearly" };

export default async function Billing({ searchParams }: PageProps<"/billing">) {
  const { organizationId, subscription, role } = await orgPage("billing:read");
  const canManage = can(role, "billing:manage");
  const params = await searchParams;
  const paymentsPage = pageSchema.parse(params);
  const historyPage = pageSchema.parse({ ...params, page: params.subscriptionPage });
  const [history, payments, scheduledFree] = await Promise.all([
    subscriptionHistory(organizationId, pageWindow(historyPage)),
    listPayments(organizationId, pageWindow(paymentsPage)),
    scheduledFreeChange(organizationId),
  ]);
  const { startsAt, endsAt, billingCycle, plan } = subscription ?? {};
  const now = new Date().getTime();
  const period = startsAt &&
    endsAt && {
      daysLeft: Math.ceil((endsAt.getTime() - now) / 86_400_000),
      percent: ((now - startsAt.getTime()) / (endsAt.getTime() - startsAt.getTime())) * 100,
    };

  return (
    <>
      <PageHeader
        title="Billing"
        action={
          canManage && (
            <Link className="btn btn-primary" href="/plans">
              Change plan
            </Link>
          )
        }
      />
      <section className="card mb-5 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="inline-flex items-center gap-2 text-sm font-medium text-ink-2">
            <Icon name="billing" /> Current subscription
          </h2>
          <Badge status={subscription ? subscriptionState(subscription) : "EXPIRED"} />
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight wrap-anywhere">{plan?.name ?? "No active plan"}</p>
        {!plan && <p className="mt-1 text-ink-2">Your last plan has ended. Choose a plan to unlock the workspace.</p>}
        {plan && (
          <p className="num mt-1 text-ink-2">
            {period && billingCycle
              ? `${CYCLES[billingCycle]}, ${period.daysLeft} ${period.daysLeft === 1 ? "day" : "days"} left`
              : "Free, with no expiry date"}
          </p>
        )}
        {period && (
          <div className="mt-4 max-w-xl">
            <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-sunken">
              <div
                className="h-full rounded-full bg-brand"
                style={{ width: `${Math.min(100, Math.max(0, period.percent))}%` }}
              />
            </div>
            <p className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-ink-3">
              <span>Started {date(startsAt)}</span>
              <span>Ends {date(endsAt)}</span>
            </p>
          </div>
        )}
        {scheduledFree && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-warn-soft px-4 py-3 text-warn">
            You move to {scheduledFree.plan.name} on {date(scheduledFree.startsAt)}.
            {canManage && (
              <ConfirmButton
                label="Cancel the change"
                className="btn-link"
                danger={false}
                method="DELETE"
                path="/api/subscription/scheduled"
                title="Cancel the scheduled change"
                success="Scheduled change cancelled"
                message={`You won't move to ${scheduledFree.plan.name}. When your paid period ends, the workspace becomes read-only until you choose a plan.`}
              />
            )}
          </div>
        )}
      </section>

      <Section title="Payments">
        <Table
          head={["Date", "Plan", "Amount", "Status", "Razorpay order and payment"]}
          empty={
            payments.total > 0 ? (
              "No payments on this page."
            ) : (
              <>
                No payments yet. They appear here when you buy a paid plan.
                {canManage && (
                  <Link className="btn btn-secondary" href="/plans">
                    See plans
                  </Link>
                )}
              </>
            )
          }
        >
          {payments.items.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{dateTime(p.paidAt ?? p.createdAt)}</td>
              <td className="whitespace-nowrap">
                {p.plan.name}, {CYCLES[p.billingCycle].toLowerCase()}
              </td>
              <td className="num whitespace-nowrap">{money(p.amount, p.currency)}</td>
              <td>
                <Badge status={p.status} />
                {p.failureReason && <p className="mt-1 text-xs text-ink-3">{p.failureReason}</p>}
                {canManage && p.status === "PAID" && !p.subscriptionId && p.failureReason && (
                  <ConfirmButton
                    label="Retry activation"
                    className="btn-link"
                    danger={false}
                    method="POST"
                    path="/api/payments/reconcile"
                    body={{ razorpay_order_id: p.razorpayOrderId }}
                    title="Retry plan activation"
                    message="Retry activating the plan using the payment already received."
                    success="Plan activation retried"
                  />
                )}
                {canManage && p.status === "CREATED" && (
                  <ConfirmButton
                    label="Cancel checkout"
                    className="btn-link"
                    danger={false}
                    method="POST"
                    path="/api/payments/cancel"
                    body={{ razorpay_order_id: p.razorpayOrderId }}
                    title="Cancel the pending checkout"
                    message="Cancel this checkout to select another plan or billing cycle. Payments already received will still be recorded."
                    success="Checkout cancelled"
                  />
                )}
                {canManage && (p.status === "FAILED" || p.status === "CANCELLED") && (
                  <Link className="btn-link" href="/plans">
                    Try again
                  </Link>
                )}
              </td>
              <td className="id">
                {p.razorpayOrderId}
                <br />
                {p.razorpayPaymentId ?? "No payment"}
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={paymentsPage.page}
          total={payments.total}
          size={paymentsPage.pageSize}
          query={{ pageSize: paymentsPage.pageSize, subscriptionPage: historyPage.page }}
          label="Payment pages"
        />
      </Section>

      <Section title="Subscription history">
        <Table
          head={["Plan", "Billing cycle", "Starts", "Ends", "Status"]}
          empty={history.total ? "No subscriptions on this page." : "No subscriptions yet"}
        >
          {history.items.map((s) => (
            <tr key={s.id}>
              <td>{s.plan.name}</td>
              <td>{s.billingCycle ? CYCLES[s.billingCycle] : "Free"}</td>
              <td className="whitespace-nowrap">{date(s.startsAt)}</td>
              <td className="whitespace-nowrap">{s.endsAt ? date(s.endsAt) : "No expiry"}</td>
              <td>
                <Badge status={subscriptionState(s)} />
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={historyPage.page}
          total={history.total}
          size={historyPage.pageSize}
          query={paymentsPage}
          pageParam="subscriptionPage"
          label="Subscription history pages"
        />
      </Section>
    </>
  );
}
