"use client";
import { useState } from "react";
import { ConfirmButton } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { SeatMeter } from "@/components/ui";
import { money } from "@/lib/format";
import { FEATURES } from "@/lib/permissions";
import { useCheckout } from "./use-checkout";

type Cycle = "MONTHLY" | "YEARLY";
type Plan = {
  id: string;
  name: string;
  description: string;
  tier: number;
  currency: string;
  monthlyPrice: number;
  yearlyPrice: number;
  features: string[];
  maxMembers: number;
};
type Current = { planId: string; tier: number; isPaid: boolean } | null;

export function PlanPicker({
  plans,
  seats,
  current,
  canManage,
}: {
  plans: Plan[];
  seats: number;
  current: Current;
  canManage: boolean;
}) {
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const { pay, pendingPlanId } = useCheckout();

  if (plans.length === 0) return <p className="card p-12 text-center text-ink-3">No plans are available right now</p>;
  return (
    <>
      <fieldset className="mb-6 inline-flex rounded-lg bg-sunken p-1">
        <legend className="sr-only">Billing cycle</legend>
        {(["MONTHLY", "YEARLY"] as const).map((c) => (
          <label
            key={c}
            className="flex h-8 max-md:h-11 cursor-pointer items-center rounded-md px-4 text-ink-2 transition-colors has-checked:bg-surface has-checked:font-medium has-checked:text-ink has-checked:ring-1 has-checked:ring-line has-focus-visible:outline-2 has-focus-visible:outline-ink"
          >
            <input type="radio" name="cycle" className="sr-only" checked={cycle === c} onChange={() => setCycle(c)} />
            {c === "MONTHLY" ? "Pay monthly" : "Pay yearly"}
          </label>
        ))}
      </fieldset>
      <ul className="flex flex-wrap gap-px overflow-hidden rounded-xl border border-line bg-line">
        {plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            seats={seats}
            cycle={cycle}
            current={current}
            canManage={canManage}
            pay={pay}
            pendingPlanId={pendingPlanId}
          />
        ))}
      </ul>
      {!canManage && <p className="mt-6 text-ink-2">Only an organization admin can change the plan.</p>}
    </>
  );
}

function PlanCard({
  plan,
  seats,
  cycle,
  current,
  canManage,
  pay,
  pendingPlanId,
}: {
  plan: Plan;
  seats: number;
  cycle: Cycle;
  current: Current;
  canManage: boolean;
  pay: (planId: string, cycle: Cycle) => void;
  pendingPlanId: string | null;
}) {
  const price = cycle === "MONTHLY" ? plan.monthlyPrice : plan.yearlyPrice;
  const isFree = price === 0;
  const isCurrent = current?.planId === plan.id;
  // Mirrors the server's rule for the labels only. The server decides.
  const isImmediate = !current?.isPaid || (!isFree && plan.tier > current.tier);
  const verb = isCurrent ? "Renew" : !current || plan.tier > current.tier ? "Upgrade to" : "Switch to";
  const startsNow = current?.isPaid
    ? "Starts now at full price. Time left on your current plan is not refunded."
    : "Starts now";

  const isTooSmall = seats > plan.maxMembers;
  const saving = cycle === "YEARLY" ? plan.monthlyPrice * 12 - plan.yearlyPrice : 0;

  return (
    <li className="flex min-w-0 flex-1 basis-56 flex-col bg-surface p-6">
      <h2 className="text-lg">{plan.name}</h2>
      <p className="mt-1 text-ink-2">{isCurrent ? "Your current plan" : plan.description}</p>
      <p className="num mt-6 text-[28px] leading-9">
        {isFree ? "Free" : money(price, plan.currency)}
        {!isFree && <span className="text-sm text-ink-3"> per {cycle === "MONTHLY" ? "month" : "year"}</span>}
      </p>
      <p className="num min-h-5 text-[13px] text-ink-3">
        {saving > 0 && `${money(saving, plan.currency)} less than 12 monthly payments`}
      </p>
      <div className="mt-4 mb-2">
        <SeatMeter used={seats} max={plan.maxMembers} />
      </div>
      <p className={isTooSmall ? "text-danger" : "text-ink-2"}>
        {plan.maxMembers} {plan.maxMembers === 1 ? "seat" : "seats"},{" "}
        {isTooSmall ? `but your team uses ${seats}` : `your team uses ${seats}`}
      </p>
      <ul className="mt-6 mb-6 space-y-2">
        {Object.entries(FEATURES).map(([feature, label]) => {
          const isIncluded = plan.features.includes(feature);
          return (
            <li key={feature} className={`flex items-center gap-2.5 ${isIncluded ? "" : "text-ink-3"}`}>
              <Icon name={isIncluded ? "check" : "none"} />
              <span>
                {!isIncluded && <span className="sr-only">Not included: </span>}
                {label}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto">
        {canManage && !isTooSmall && isFree && !isCurrent && (
          <ConfirmButton
            label={`Switch to ${plan.name}`}
            className="btn btn-secondary w-full"
            danger={false}
            method="POST"
            path="/api/subscription"
            body={{ planId: plan.id }}
            title={`Switch to ${plan.name}`}
            message={
              isImmediate
                ? "This takes effect now. No payment is needed."
                : "You keep your paid plan until its period ends, then move to this one. No payment is needed."
            }
            success={isImmediate ? `You're on ${plan.name}` : `${plan.name} starts when your paid period ends`}
          />
        )}
        {canManage && !isTooSmall && !isFree && (
          <>
            <button
              type="button"
              className={`btn w-full ${isImmediate ? "btn-primary" : "btn-secondary"}`}
              disabled={pendingPlanId !== null}
              onClick={() => pay(plan.id, cycle)}
            >
              {pendingPlanId === plan.id ? "Working…" : `${verb} ${plan.name}`}
            </button>
            <p className="mt-2 text-xs text-ink-3">
              {isImmediate ? startsNow : "You pay now; it starts when your current period ends"}
            </p>
          </>
        )}
      </div>
    </li>
  );
}
