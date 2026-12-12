import { verifySchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { verifyPayment } from "@/server/services/payments";

export const POST = orgRoute("billing:manage", async (ctx, req) =>
  verifyPayment(ctx, await readBody(req, verifySchema)),
);
