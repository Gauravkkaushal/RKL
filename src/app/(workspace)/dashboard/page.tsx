import Link from "next/link";
import { Icon } from "@/components/icons";
import { ActivityList, Badge, Empty, Facts, PageHeader, SeatMeter, Section } from "@/components/ui";
import { date } from "@/lib/format";
import { can, permissionFailure } from "@/lib/permissions";
import { dashboard } from "@/server/services/organization";
import { recentOpenTasks } from "@/server/services/tasks";
import { orgPage } from "@/server/session";
import { InviteMember } from "../team/team-forms";

export default async function Dashboard() {
  const ctx = await orgPage("org:read");
  const { subscription, role } = ctx;
  const seesTeam = can(role, "team:read");
  const hasTasks = subscription?.plan.features.includes("TASKS");
  const [{ organization, memberCount, seatsUsed, activity }, openTasks] = await Promise.all([
    dashboard(ctx),
    hasTasks ? recentOpenTasks(ctx) : [],
  ]);
  const max = subscription?.plan.maxMembers;
  const open = Math.max(0, (max ?? 0) - seatsUsed);
  const paid = Boolean(subscription?.billingCycle);
  const canInvite = !permissionFailure(role, "team:invite", subscription);
  const canReadActivity = !permissionFailure(role, "activity:read", subscription);

  return (
    <>
      <PageHeader title="Dashboard" action={canInvite && <InviteMember disabled={open === 0} />} />
      <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] sm:gap-4">
        <section
          aria-labelledby="plan-summary"
          className="plan-surface flex flex-col items-start rounded-xl p-4 text-white sm:p-5"
        >
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-white/85">
              <Icon name="plans" /> Subscription
            </span>
            <Badge status={subscription ? "ACTIVE" : "EXPIRED"} />
          </div>
          <h2 id="plan-summary" className="mt-2 text-2xl font-semibold tracking-tight wrap-anywhere">
            {subscription ? `${subscription.plan.name} plan` : "No active plan"}
          </h2>
          <p className="mt-1 text-sm text-white/85">
            {!subscription
              ? "Choose a plan to restore workspace access."
              : subscription.endsAt
                ? `${subscription.billingCycle === "YEARLY" ? "Yearly" : "Monthly"} · Ends ${date(subscription.endsAt)}`
                : "No expiry date"}
          </p>
          <Link
            className="btn mt-3 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-white"
            href={paid ? "/billing" : "/plans"}
          >
            {paid ? "View billing" : "See plans"}
            <Icon name="chevron" />
          </Link>
        </section>
        <section aria-labelledby="seat-summary" className="card p-4 sm:p-5">
          <h2 id="seat-summary" className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
            <Icon name="team" /> Team seats
          </h2>
          {max !== undefined && (
            <div className="mt-2.5 space-y-2.5">
              <div className="num flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p>
                  <span className="text-2xl font-semibold tracking-tight">{seatsUsed}</span>
                  <span className="ml-1.5 text-sm text-ink-3">of {max} seats used</span>
                </p>
                <p className="text-xs font-medium text-brand">{open} available</p>
              </div>
              <SeatMeter used={seatsUsed} max={max} />
            </div>
          )}
          <p className="num mt-2.5 text-xs text-ink-3">
            {memberCount} active {memberCount === 1 ? "member" : "members"}
            {seatsUsed > memberCount && `, ${seatsUsed - memberCount} invited`}
          </p>
        </section>
      </div>

      <div className={`grid items-start gap-x-4 ${hasTasks ? "xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : ""}`}>
        {hasTasks && (
          <Section
            title={can(role, "task:manage") ? "Open tasks" : "Your open tasks"}
            action={
              <Link className="btn-link" href="/tasks">
                All tasks
              </Link>
            }
          >
            {openTasks.length === 0 ? (
              <Empty>
                {can(role, "task:manage") ? (
                  <>
                    No open tasks.{" "}
                    <Link className="btn btn-secondary" href="/tasks">
                      Add a task
                    </Link>
                  </>
                ) : (
                  "Nothing is waiting for you"
                )}
              </Empty>
            ) : (
              <ul>
                {openTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
                    <span className="min-w-0 wrap-anywhere">
                      <span className="font-medium">{t.title}</span>
                      <span className="block text-[13px] text-ink-3">{t.assignee?.user.name ?? "Nobody assigned"}</span>
                    </span>
                    <Badge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section
          title={seesTeam ? "Recent activity" : "Your recent activity"}
          action={
            canReadActivity && (
              <Link className="btn-link" href="/activity">
                View activity
              </Link>
            )
          }
        >
          <ActivityList items={activity} />
        </Section>
      </div>

      <Section
        title="Organization profile"
        action={
          can(role, "org:update") && (
            <Link className="btn-link" href="/settings">
              Edit profile
            </Link>
          )
        }
      >
        <Facts
          items={[
            ["Organization", organization.name],
            ["Industry", organization.industry],
            ["Phone", organization.phone],
            ["Website", organization.website],
            ["Address", organization.address],
            ["Registered", date(organization.createdAt)],
          ]}
        />
      </Section>
    </>
  );
}
