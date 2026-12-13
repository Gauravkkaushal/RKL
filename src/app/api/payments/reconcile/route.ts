import { paymentOrderSchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { reconcilePayment } from "@/server/services/payments";

export const POST = orgRoute("billing:manage", async (ctx, req) =>
  reconcilePayment(ctx, (await readBody(req, paymentOrderSchema)).razorpay_order_id),
);
