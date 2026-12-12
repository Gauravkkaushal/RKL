import Link from "next/link";
import { ConfirmButton } from "@/components/dialog";
import { Badge, PageHeader, Section, Table } from "@/components/ui";
import { can } from "@/lib/permissions";
import { date, dateTime, money, subscriptionState } from "@/lib/format";
import { listPayments } from "@/server/services/payments";
import { subscriptionHistory } from "@/server/services/subscriptions";
import { orgPage } from "@/server/session";

const CYCLES = { MONTHLY: "Monthly", YEARLY: "Yearly" };

export default async function Billing() {
  const { organizationId, subscription, role } = await orgPage("billing:read");
  const canManage = can(role, "billing:manage");
  const [history, payments] = await Promise.all([subscriptionHistory(organizationId), listPayments(organizationId)]);
  const scheduledFree = history.find((s) => !s.billingCycle && subscriptionState(s) === "SCHEDULED");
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
      <section className="card mb-6 p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-normal text-ink-2">Current subscription</h2>
          <Badge status={subscription ? subscriptionState(subscription) : "EXPIRED"} />
        </div>
        <p className="mt-2 text-[28px] leading-9">{plan?.name ?? "No active plan"}</p>
        {!plan && <p className="mt-1 text-ink-2">Your last plan has ended. Choose a plan to unlock the workspace.</p>}
        {plan && (
          <p className="num mt-1 text-ink-2">
            {period && billingCycle
              ? `${CYCLES[billingCycle]}, ${period.daysLeft} ${period.daysLeft === 1 ? "day" : "days"} left`
              : "Free, with no expiry date"}
          </p>
        )}
        {period && (
          <div className="mt-6">
            <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-ink" style={{ width: `${period.percent}%` }} />
            </div>
            <p className="mt-2 flex justify-between gap-4 text-[13px] text-ink-3">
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
            <>
              No payments yet. They appear here when you buy a paid plan.
              {canManage && (
                <Link className="btn btn-secondary" href="/plans">
                  See plans
                </Link>
              )}
            </>
          }
        >
          {payments.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{dateTime(p.paidAt ?? p.createdAt)}</td>
              <td className="whitespace-nowrap">
                {p.plan.name}, {CYCLES[p.billingCycle].toLowerCase()}
              </td>
              <td className="num whitespace-nowrap">{money(p.amount, p.currency)}</td>
              <td>
                <Badge status={p.status} />
                {p.failureReason && <p className="mt-1 text-xs text-ink-3">{p.failureReason}</p>}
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
      </Section>

      <Section title="Subscription history">
        <Table head={["Plan", "Billing cycle", "Starts", "Ends", "Status"]} empty="No subscriptions yet">
          {history.map((s) => (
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
      </Section>
    </>
  );
}
