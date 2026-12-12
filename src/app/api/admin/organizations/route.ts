import { orgFilterSchema } from "@/lib/schemas";
import { adminRoute, listJson, query } from "@/server/http";
import { listOrganizations } from "@/server/services/admin";

export const GET = adminRoute(async (_ctx, req) => {
  const filter = orgFilterSchema.parse(query(req));
  return listJson(await listOrganizations(filter), filter);
});
