import { orderSchema } from "@/lib/schemas";
import { created, orgRoute, readBody } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { createOrder } from "@/server/services/payments";

export const POST = orgRoute("billing:manage", async (ctx, req) => {
  await rateLimit(`order:${ctx.organizationId}`, 20, 3600);
  return created(await createOrder(ctx, await readBody(req, orderSchema)));
});
