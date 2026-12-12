import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/dialog";
import { Badge, Facts, PageHeader, Section, Table } from "@/components/ui";
import { date, dateTime, money, subscriptionState } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/permissions";
import { AppError } from "@/server/errors";
import { organizationDetail } from "@/server/services/admin";
import { adminPage } from "@/server/session";

export default async function OrganizationDetail({ params }: PageProps<"/admin/organizations/[id]">) {
  await adminPage();
  const o = await organizationDetail((await params).id).catch((err) => {
    if (err instanceof AppError) notFound();
    throw err;
  });
  const isActive = o.status === "ACTIVE";
  const profile = [
    ["Registered", date(o.createdAt)],
    ["Industry", o.industry],
    ["Phone", o.phone],
    ["Website", o.website],
    ["Address", o.address],
  ] as const;

  return (
    <>
      <PageHeader
        title={o.name}
        action={
          <div className="flex items-center gap-4">
            <Badge status={o.status} />
            <ConfirmButton
              label={isActive ? "Suspend" : "Reactivate"}
              className={`btn ${isActive ? "btn-danger-quiet" : "btn-primary"}`}
              danger={isActive}
              typeToConfirm={isActive ? o.name : undefined}
              method="PATCH"
              path={`/api/admin/organizations/${o.id}`}
              body={{ status: isActive ? "SUSPENDED" : "ACTIVE" }}
              title={`${isActive ? "Suspend" : "Reactivate"} ${o.name}`}
              success={`${o.name} was ${isActive ? "suspended" : "reactivated"}`}
              message={
                isActive
                  ? "Everyone in this organization loses access to the workspace right away. Their data is kept and you can undo this."
                  : "Everyone in this organization gets their access back right away."
              }
            />
          </div>
        }
      />
      <Section title="Profile">
        <Facts items={profile} />
      </Section>
      <Section title="Team members">
        <Table head={["Name", "Email", "Role", "Status"]} empty="No members">
          {o.memberships.map((m) => (
            <tr key={m.id}>
              <td>{m.user.name}</td>
              <td>{m.user.email}</td>
              <td className="whitespace-nowrap">{ROLE_LABELS[m.role]}</td>
              <td>
                <Badge status={m.status} />
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title="Subscriptions">
        <Table head={["Plan", "Starts", "Ends", "Status"]} empty="No subscriptions">
          {o.subscriptions.map((s) => (
            <tr key={s.id}>
              <td>{s.plan.name}</td>
              <td className="whitespace-nowrap">{date(s.startsAt)}</td>
              <td className="whitespace-nowrap">{s.endsAt ? date(s.endsAt) : "No expiry"}</td>
              <td>
                <Badge status={subscriptionState(s)} />
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title="Payments">
        <Table
          head={["Date", "Plan", "Amount", "Status", "Razorpay order"]}
          empty="This organization hasn't paid for a plan yet"
        >
          {o.payments.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{dateTime(p.createdAt)}</td>
              <td>{p.plan.name}</td>
              <td className="num whitespace-nowrap">{money(p.amount, p.currency)}</td>
              <td>
                <Badge status={p.status} />
              </td>
              <td className="id">{p.razorpayOrderId}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
