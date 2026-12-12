import Link from "next/link";
import { ActivityList, Badge, Empty, Facts, PageHeader, SeatPlan, Section } from "@/components/ui";
import { date } from "@/lib/format";
import { can } from "@/lib/permissions";
import { dashboard } from "@/server/services/organization";
import { listTasks } from "@/server/services/tasks";
import { listInvitations, listMembers } from "@/server/services/team";
import { orgPage } from "@/server/session";

export default async function Dashboard() {
  const ctx = await orgPage("org:read");
  const { subscription, organizationId, role } = ctx;
  const seesTeam = can(role, "team:read");
  const hasTasks = subscription?.plan.features.includes("TASKS");
  const [{ organization, memberCount, seatsUsed, activity }, members, invitations, tasks] = await Promise.all([
    dashboard(ctx),
    seesTeam ? listMembers(organizationId) : [],
    seesTeam ? listInvitations(organizationId) : [],
    hasTasks ? listTasks(ctx) : [],
  ]);
  const people = [
    ...members.filter((m) => m.status === "ACTIVE").map((m) => ({ name: m.user.name })),
    ...invitations.filter((i) => i.expiresAt > new Date()).map((i) => ({ name: i.name, isInvite: true })),
  ];
  const max = subscription?.plan.maxMembers;
  const open = max === undefined ? 0 : Math.max(0, max - seatsUsed);
  const openTasks = tasks.filter((t) => t.status !== "DONE");

  return (
    <>
      <PageHeader title="Dashboard" />
      <section
        aria-labelledby="seats"
        className="mb-6 grid gap-8 rounded-xl bg-ink p-6 text-white md:p-8 xl:grid-cols-[320px_1fr] xl:items-center xl:gap-12"
      >
        <div>
          <h2 id="seats" className="text-4xl">
            {max === undefined ? (
              "No active plan"
            ) : (
              <>
                <span className="num">{open || "No"}</span> {open === 1 ? "seat" : "seats"} open
              </>
            )}
          </h2>
          <p className="num mt-3 text-white/75">
            {memberCount} active {memberCount === 1 ? "member" : "members"}
            {seatsUsed > memberCount && `, ${seatsUsed - memberCount} invited`}
          </p>
          <p className="mt-1 text-white/75">
            {!subscription
              ? "The subscription has expired"
              : `${subscription.plan.name} plan is active, ${
                  subscription.endsAt
                    ? `paid ${subscription.billingCycle === "YEARLY" ? "yearly" : "monthly"} until ${date(subscription.endsAt)}`
                    : "free with no expiry date"
                }`}
          </p>
          <Link className="btn mt-6 bg-white text-ink hover:bg-line focus-visible:outline-white" href="/plans">
            See plans
          </Link>
        </div>
        <SeatPlan
          people={people}
          used={seatsUsed}
          max={max ?? seatsUsed}
          inviteHref={can(role, "team:invite") ? "/team" : undefined}
        />
      </section>

      <div className={`grid items-start gap-x-6 ${hasTasks ? "lg:grid-cols-2" : ""}`}>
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
                {openTasks.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
                    <span className="min-w-0 wrap-anywhere">
                      {t.title}
                      <span className="block text-[13px] text-ink-3">{t.assignee?.user.name ?? "Nobody assigned"}</span>
                    </span>
                    <Badge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section title={seesTeam ? "Recent activity" : "Your recent activity"}>
          <ActivityList items={activity} />
        </Section>
      </div>

      <Section
        title={organization.name}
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
