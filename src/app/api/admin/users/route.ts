import { userFilterSchema } from "@/lib/schemas";
import { adminRoute, listJson, query } from "@/server/http";
import { listUsers } from "@/server/services/admin";

export const GET = adminRoute(async (_ctx, req) => {
  const filter = userFilterSchema.parse(query(req));
  return listJson(await listUsers(filter), filter);
});
