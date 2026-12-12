import { webhookRoute } from "@/server/http";
import { handleWebhook } from "@/server/services/payments";

/** Called by Razorpay, so it is authenticated by the HMAC signature instead of a session. */
export const POST = webhookRoute(async (req) =>
  // The signature covers the exact bytes, so the body must not be parsed and re-serialized.
  handleWebhook(await req.text(), req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id")),
);
