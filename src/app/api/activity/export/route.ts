import { orgRoute } from "@/server/http";
import { activityCsv } from "@/server/services/organization";

export const GET = orgRoute(
  "activity:export",
  async (ctx) =>
    new Response(await activityCsv(ctx), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="activity.csv"',
      },
    }),
);
