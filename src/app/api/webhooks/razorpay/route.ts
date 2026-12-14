import { readRawBody, webhookRoute } from "@/server/http";
import { handleWebhook } from "@/server/services/payments";

/** Called by Razorpay, so it is authenticated by the HMAC signature instead of a session. */
export const POST = webhookRoute(async (req) => {
  const signature = req.headers.get("x-razorpay-signature");
  // The signature covers the exact bytes, so the body must not be parsed and re-serialized.
  return handleWebhook(signature ? await readRawBody(req, 4_500_000) : "", signature);
});
