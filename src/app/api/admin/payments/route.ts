import { paymentFilterSchema } from "@/lib/schemas";
import { adminRoute, listJson, query } from "@/server/http";
import { listAllPayments } from "@/server/services/admin";

export const GET = adminRoute(async (_ctx, req) => {
  const filter = paymentFilterSchema.parse(query(req));
  return listJson(await listAllPayments(filter), filter);
});
