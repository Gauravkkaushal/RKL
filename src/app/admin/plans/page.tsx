import { ConfirmButton } from "@/components/dialog";
import { Badge, PageHeader, Section, Table } from "@/components/ui";
import { money } from "@/lib/format";
import { FEATURES, type Feature } from "@/lib/permissions";
import { listPlans } from "@/server/services/admin";
import { adminPage } from "@/server/session";
import { PlanDialog } from "./plan-dialog";

export default async function AdminPlans() {
  await adminPage();
  const plans = await listPlans();
  return (
    <>
      <PageHeader
        title="Plans"
        description="Limits and features apply to current subscribers right away. Price changes apply to new payments only."
        action={<PlanDialog />}
      />
      <Section title={`${plans.length} ${plans.length === 1 ? "plan" : "plans"}`}>
        <Table
          head={["Plan", "Monthly", "Yearly", "Members", "Features", "In use", "Status", ""]}
          empty={
            <>
              No plans yet. Organizations can subscribe once there is one. <PlanDialog />
            </>
          }
        >
          {plans.map((plan) => (
            <tr key={plan.id}>
              <td className="min-w-40">
                {plan.name}
                <br />
                <span className="text-ink-3">
                  {plan.description}, tier {plan.tier}
                </span>
              </td>
              <td className="num whitespace-nowrap">{money(plan.monthlyPrice, plan.currency)}</td>
              <td className="num whitespace-nowrap">{money(plan.yearlyPrice, plan.currency)}</td>
              <td className="num">{plan.maxMembers}</td>
              <td className="min-w-40">{plan.features.map((f) => FEATURES[f as Feature]).join(", ") || "None"}</td>
              <td className="num">{plan._count.subscriptions}</td>
              <td>
                <Badge status={plan.isActive ? "ACTIVE" : "INACTIVE"} />
              </td>
              <td>
                <div className="flex justify-end gap-4">
                  <PlanDialog plan={plan} />
                  <ConfirmButton
                    label={plan.isActive ? "Deactivate" : "Activate"}
                    className={plan.isActive ? "btn-link-danger" : "btn-link"}
                    danger={plan.isActive}
                    method="PATCH"
                    path={`/api/admin/plans/${plan.id}`}
                    body={{ isActive: !plan.isActive }}
                    title={`${plan.isActive ? "Deactivate" : "Activate"} ${plan.name}`}
                    success={`${plan.name} was ${plan.isActive ? "deactivated" : "activated"}`}
                    message={
                      plan.isActive
                        ? "Organizations can no longer choose it. Current subscribers keep it until their period ends."
                        : "Organizations will be able to choose it."
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
