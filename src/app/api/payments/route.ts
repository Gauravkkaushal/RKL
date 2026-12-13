import { pageSchema, pageWindow } from "@/lib/schemas";
import { listJson, orgRoute, query } from "@/server/http";
import { listPayments } from "@/server/services/payments";

export const GET = orgRoute("billing:read", async (ctx, req) => {
  const paging = pageSchema.parse(query(req));
  return listJson(await listPayments(ctx.organizationId, pageWindow(paging)), paging);
});
