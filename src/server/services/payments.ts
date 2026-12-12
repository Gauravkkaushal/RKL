import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { orderSchema, verifySchema } from "@/lib/schemas";
import { audit } from "../audit";
import { sha256 } from "../crypto";
import { db, lockOrg, type Tx } from "../db";
import { AppError, conflict, notFound } from "../errors";
import {
  createRazorpayOrder,
  fetchCapturedPayment,
  isValidPaymentSignature,
  isValidWebhookSignature,
  razorpayKeyId,
  type RazorpayPayment,
} from "../razorpay";
import type { OrgContext } from "../session";
import { applyPlan, assertSelectable, isFree } from "./subscriptions";

/** Step 1: create the order. The price comes from our own plan row, never from the request. */
export async function createOrder(ctx: OrgContext, { planId, billingCycle }: z.output<typeof orderSchema>) {
  const { organizationId } = ctx;
  const plan = await assertSelectable(organizationId, planId);
  if (isFree(plan)) throw conflict("This plan is free and needs no payment.");

  const isUpgrade = plan.tier > (ctx.subscription?.plan.tier ?? -1);
  const paidQueue = await db.subscription.count({
    where: { organizationId, status: "ACTIVE", billingCycle: { not: null }, startsAt: { gt: new Date() } },
  });
  if (paidQueue && !isUpgrade) throw conflict("You already have a paid plan change scheduled.");

  const id = randomUUID();
  const amount = billingCycle === "YEARLY" ? plan.yearlyPrice : plan.monthlyPrice;
  const { currency } = plan;
  const order = await createRazorpayOrder({
    amount,
    currency,
    receipt: id,
    notes: { organizationId, planId, billingCycle },
  });
  await db.payment.create({
    data: { id, organizationId, planId, billingCycle, amount, currency, razorpayOrderId: order.id },
  });
  return {
    keyId: razorpayKeyId(),
    orderId: order.id,
    amount,
    currency,
    description: `${plan.name} (${billingCycle.toLowerCase()})`,
    prefill: { name: ctx.userName, email: ctx.userEmail },
  };
}

/** Step 2: the browser says it paid. Trust nothing until the signature and Razorpay itself agree. */
export async function verifyPayment(ctx: OrgContext, input: z.output<typeof verifySchema>) {
  const payment = await db.payment.findFirst({
    where: { razorpayOrderId: input.razorpay_order_id, organizationId: ctx.organizationId },
  });
  if (!payment) throw notFound("Payment");
  if (!isValidPaymentSignature(payment.razorpayOrderId, input.razorpay_payment_id, input.razorpay_signature))
    throw new AppError(400, "INVALID_SIGNATURE", "We could not verify this payment.");

  const remote = await fetchCapturedPayment(input.razorpay_payment_id);
  return db.$transaction((tx) => settle(tx, remote, ctx.userId));
}

/**
 * The only code that marks a payment PAID and activates a paid plan, shared by the browser callback
 * and the webhook. The organization lock plus the PAID check make it safe to run any number of times.
 */
async function settle(tx: Tx, remote: RazorpayPayment, actorId: string | null) {
  const found = await tx.payment.findUnique({ where: { razorpayOrderId: remote.order_id } });
  if (!found) throw notFound("Payment");
  await lockOrg(tx, found.organizationId);
  // Read again now that we hold the lock: another request may have settled it while we waited.
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: found.id }, include: { plan: true } });
  if (payment.status === "PAID") return { status: "PAID", alreadyProcessed: true };

  if (remote.status !== "captured") throw conflict("This payment has not been completed.", "PAYMENT_NOT_CAPTURED");
  if (remote.amount !== payment.amount || remote.currency !== payment.currency)
    throw conflict("The paid amount does not match the order.", "AMOUNT_MISMATCH");

  const { organizationId, plan } = payment;
  const subscription = await applyPlan(tx, organizationId, plan, payment.billingCycle);
  await tx.payment.update({
    where: { id: payment.id },
    data: {
      status: "PAID",
      razorpayPaymentId: remote.id,
      paidAt: new Date(),
      failureReason: null,
      subscriptionId: subscription.id,
    },
  });
  const isScheduled = subscription.startsAt > new Date();
  await audit(tx, {
    organizationId,
    actorId,
    action: "payment.succeeded",
    message: `Payment received: ${plan.name} ${isScheduled ? "starts when the current period ends" : "plan activated"}`,
  });
  return { status: "PAID", alreadyProcessed: false };
}

/** The user closed the checkout. Harmless if untrue: a verified payment still settles the order later. */
export async function cancelPayment(ctx: OrgContext, razorpayOrderId: string) {
  const { count } = await db.payment.updateMany({
    where: { razorpayOrderId, organizationId: ctx.organizationId, status: "CREATED" },
    data: { status: "CANCELLED", failureReason: "Checkout closed before payment" },
  });
  if (!count) throw notFound("Pending payment");
}

type WebhookPayload = { event: string; payload?: { payment?: { entity?: RazorpayPayment } } };

/** Verifies and applies a Razorpay event, at most once each. @throws 401 on a bad signature. */
export async function handleWebhook(rawBody: string, signature: string | null, eventId: string | null) {
  if (!signature || !isValidWebhookSignature(rawBody, signature))
    throw new AppError(401, "INVALID_SIGNATURE", "Invalid webhook signature.");
  const { event, payload } = JSON.parse(rawBody) as WebhookPayload;
  const remote = payload?.payment?.entity;

  return db.$transaction(async (tx) => {
    // Claim and process the event in one transaction: a retry after a failure runs again,
    // while a redelivery after success stops here.
    const { count } = await tx.webhookEvent.createMany({
      data: { id: eventId ?? sha256(rawBody), type: event },
      skipDuplicates: true,
    });
    if (!count) return { status: "duplicate" };
    // The Razorpay account may be shared with other apps, so ignore orders that are not ours.
    if (!remote || !(await tx.payment.count({ where: { razorpayOrderId: remote.order_id } })))
      return { status: "ignored" };

    if (event === "payment.captured" || event === "order.paid") {
      await settle(tx, remote, null);
    } else if (event === "payment.failed") {
      // A PAID order is never downgraded by a late failure event from an earlier attempt.
      const failed = await tx.payment.updateManyAndReturn({
        where: { razorpayOrderId: remote.order_id, status: { not: "PAID" } },
        data: { status: "FAILED", failureReason: remote.error_description ?? "Payment failed" },
        include: { plan: { select: { name: true } } },
      });
      for (const { organizationId, plan } of failed)
        await audit(tx, {
          organizationId,
          actorId: null,
          action: "payment.failed",
          message: `Payment failed: ${plan.name} plan`,
        });
    } else return { status: "ignored" };
    return { status: "processed" };
  });
}

/** The organization's payments, newest first. */
export const listPayments = (organizationId: string) =>
  db.payment.findMany({
    where: { organizationId },
    include: { plan: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
