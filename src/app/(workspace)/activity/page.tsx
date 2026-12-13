import { ActivityList, PageHeader, Pager, Section } from "@/components/ui";
import { pageSchema, pageWindow } from "@/lib/schemas";
import { activityLog } from "@/server/services/organization";
import { orgPage } from "@/server/session";

export default async function Activity({ searchParams }: PageProps<"/activity">) {
  const ctx = await orgPage("activity:read");
  const canExport = ctx.subscription?.plan.features.includes("DATA_EXPORT");
  const paging = pageSchema.parse(await searchParams);
  const { items, total } = await activityLog(ctx, pageWindow(paging));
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
        <ActivityList items={items} />
        <Pager page={paging.page} total={total} size={paging.pageSize} query={paging} />
      </Section>
    </>
  );
}
