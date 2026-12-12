import { PageHeader } from "@/components/ui";
import { can } from "@/lib/permissions";
import { activePlans, seatsUsed } from "@/server/services/subscriptions";
import { orgPage } from "@/server/session";
import { PlanPicker } from "./plan-picker";

export default async function Plans() {
  const { subscription, role, organizationId } = await orgPage("plan:read");
  const [plans, seats] = await Promise.all([activePlans(), seatsUsed(organizationId)]);
  return (
    <>
      <PageHeader
        title="Plans"
        description="Upgrades start as soon as the payment is verified. Downgrades and renewals start when the current period ends."
      />
      <PlanPicker
        plans={plans.toSorted((a, b) => a.monthlyPrice - b.monthlyPrice)}
        seats={seats}
        current={
          subscription && { planId: subscription.planId, tier: subscription.plan.tier, isPaid: !!subscription.endsAt }
        }
        canManage={can(role, "billing:manage")}
      />
    </>
  );
}
