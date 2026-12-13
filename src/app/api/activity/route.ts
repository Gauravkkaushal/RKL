import { pageSchema, pageWindow } from "@/lib/schemas";
import { listJson, orgRoute, query } from "@/server/http";
import { activityLog } from "@/server/services/organization";

export const GET = orgRoute("activity:read", async (ctx, req) => {
  const paging = pageSchema.parse(query(req));
  return listJson(await activityLog(ctx, pageWindow(paging)), paging);
});
