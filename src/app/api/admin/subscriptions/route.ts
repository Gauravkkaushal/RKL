import { pageSchema } from "@/lib/schemas";
import { adminRoute, listJson, query } from "@/server/http";
import { listAllSubscriptions } from "@/server/services/admin";

export const GET = adminRoute(async (_ctx, req) => {
  const filter = pageSchema.parse(query(req));
  return listJson(await listAllSubscriptions(filter), filter);
});
