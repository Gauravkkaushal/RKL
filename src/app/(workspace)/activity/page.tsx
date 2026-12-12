import { ActivityList, PageHeader, Section } from "@/components/ui";
import { activityLog } from "@/server/services/organization";
import { orgPage } from "@/server/session";

export default async function Activity() {
  const ctx = await orgPage("activity:read");
  const canExport = ctx.subscription?.plan.features.includes("DATA_EXPORT");
  return (
    <>
      <PageHeader
        title="Activity"
        description="Who changed what in your organization"
        action={
          canExport && (
            <a className="btn btn-secondary" href="/api/activity/export" download>
              Export CSV
            </a>
          )
        }
      />
      <Section title="Log">
        <ActivityList items={await activityLog(ctx)} />
      </Section>
    </>
  );
}
