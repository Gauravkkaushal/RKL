import { cancelPaymentSchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { cancelPayment } from "@/server/services/payments";

export const POST = orgRoute("billing:manage", async (ctx, req) =>
  cancelPayment(ctx, (await readBody(req, cancelPaymentSchema)).razorpay_order_id),
);
