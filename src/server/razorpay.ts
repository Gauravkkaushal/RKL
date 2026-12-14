import "server-only";
import { hmacSha256, safeEqual } from "./crypto";
import { AppError } from "./errors";

const unavailable = () => new AppError(503, "PAYMENTS_UNAVAILABLE", "Payments are not available right now.");

function credentials() {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!keyId || !secret) throw unavailable();
  // This project is sandbox-only, so a live key must never work by accident.
  if (!keyId.startsWith("rzp_test_")) throw new Error("RAZORPAY_KEY_ID must be a test key (rzp_test_...)");
  return { keyId, secret };
}

export const razorpayKeyId = () => credentials().keyId;

async function call<T>(path: string, body?: unknown): Promise<T> {
  const { keyId, secret } = credentials();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("Razorpay request failed", res.status);
    void res.body?.cancel().catch(() => {});
    throw new AppError(502, "PAYMENT_GATEWAY_ERROR", "The payment gateway rejected the request. Please try again.");
  }
  return res.json();
}

export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  error_description?: string | null;
};

export const createRazorpayOrder = (order: {
  amount: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}) => call<{ id: string }>("/orders", order);

/** Fetches a payment from Razorpay, capturing it first if it is only authorized. */
export async function fetchCapturedPayment(id: string) {
  const path = `/payments/${encodeURIComponent(id)}`;
  const payment = await call<RazorpayPayment>(path);
  if (payment.status !== "authorized") return payment;
  // If the capture fails, Razorpay's auto-capture may have got there first: look again.
  return call<RazorpayPayment>(`${path}/capture`, { amount: payment.amount, currency: payment.currency }).catch(() =>
    call<RazorpayPayment>(path),
  );
}

export const isValidPaymentSignature = (orderId: string, paymentId: string, signature: string) =>
  safeEqual(hmacSha256(`${orderId}|${paymentId}`, credentials().secret), signature);

export function isValidWebhookSignature(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw unavailable();
  return safeEqual(hmacSha256(rawBody, secret), signature);
}
