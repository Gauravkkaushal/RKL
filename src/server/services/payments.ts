import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Payment, Plan } from "@/generated/prisma/client";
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
import {
  applyPlan,
  assertSelectable,
  capacityProblem,
  checkoutCutoff,
  currentSubscription,
  isFree,
  lockPlanLimits,
  openCheckout,
  scheduledChange,
  seatsUsed,
} from "./subscriptions";

const queueProblem = "You already have a paid plan change scheduled.";

async function checkoutPlan(tx: Tx, organizationId: string, planId: string, billingCycle: Payment["billingCycle"]) {
  await lockOrg(tx, organizationId);
  const plan = await assertSelectable(organizationId, planId, tx);
  if (isFree(plan)) throw conflict("This plan is free and needs no payment.");

  const now = new Date();
  const current = await currentSubscription(organizationId, tx);
  const currentTier = current?.plan.tier ?? -1;
  const isUpgrade = plan.tier > currentTier;
  if (
    await tx.payment.count({
      where: {
        organizationId,
        planId,
        billingCycle,
        status: "PAID",
        subscriptionId: null,
        failureReason: { not: null },
      },
    })
  )
    throw conflict("Payment received for this plan. Open Billing to finish the plan change.", "PLAN_CHANGE_PENDING");
  if (
    !isUpgrade &&
    (await tx.subscription.count({ where: { ...scheduledChange(organizationId, now), billingCycle: { not: null } } }))
  )
    throw conflict(queueProblem);

  const checkout = await tx.payment.findFirst({
    where: { ...openCheckout(organizationId, now), planId, billingCycle },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (
    !checkout &&
    !isUpgrade &&
    (await tx.payment.count({ where: { ...openCheckout(organizationId, now), plan: { tier: { lte: currentTier } } } }))
  )
    throw conflict("Finish or cancel the pending checkout before opening another plan change.", "CHECKOUT_PENDING");

  return { plan, checkout };
}

function checkoutDetails(ctx: OrgContext, plan: Plan, payment: Payment) {
  return {
    keyId: razorpayKeyId(),
    orderId: payment.razorpayOrderId,
    amount: payment.amount,
    currency: payment.currency,
    description: `${plan.name} (${payment.billingCycle.toLowerCase()})`,
    prefill: { name: ctx.userName, email: ctx.userEmail },
  };
}

/** Step 1: create the order. The price comes from our own plan row, never from the request. */
export async function createOrder(ctx: OrgContext, { planId, billingCycle }: z.output<typeof orderSchema>) {
  const { organizationId } = ctx;
  const { plan, checkout } = await db.$transaction((tx) => checkoutPlan(tx, organizationId, planId, billingCycle));
  if (checkout) return checkoutDetails(ctx, plan, checkout);

  const id = randomUUID();
  const amount = billingCycle === "YEARLY" ? plan.yearlyPrice : plan.monthlyPrice;
  const { currency } = plan;
  const order = await createRazorpayOrder({
    amount,
    currency,
    receipt: id,
    notes: { organizationId, planId, billingCycle },
  });
  // Keep the gateway call outside the lock. Only return an order after rechecking and reserving the checkout locally.
  const reserved = await db.$transaction(async (tx) => {
    const { plan, checkout } = await checkoutPlan(tx, organizationId, planId, billingCycle);
    if (checkout) return checkout;
    if ((billingCycle === "YEARLY" ? plan.yearlyPrice : plan.monthlyPrice) !== amount || plan.currency !== currency)
      throw conflict("This plan's price changed. Please reopen the checkout.");
    await tx.payment.updateMany({
      where: { organizationId, status: "CREATED", createdAt: { lte: checkoutCutoff(new Date()) } },
      data: { status: "CANCELLED", failureReason: "Checkout expired before payment" },
    });
    return tx.payment.create({
      data: { id, organizationId, planId, billingCycle, amount, currency, razorpayOrderId: order.id },
    });
  });
  return checkoutDetails(ctx, plan, reserved);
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
  if (remote.order_id !== payment.razorpayOrderId)
    throw conflict("The payment does not match the order.", "ORDER_MISMATCH");
  return db.$transaction((tx) => settle(tx, payment, remote, ctx.userId));
}

function settled(payment: Payment, alreadyProcessed: boolean) {
  return { status: "PAID", alreadyProcessed, planChangePending: !payment.subscriptionId && !!payment.failureReason };
}

/** A captured order can wait safely for a valid seat count or for an earlier paid change to start. */
async function applyPaidPlan(tx: Tx, payment: Payment, actorId: string | null) {
  const { organizationId } = payment;
  await lockPlanLimits(tx, [payment.planId]);
  const plan = await tx.plan.findUniqueOrThrow({ where: { id: payment.planId } });
  const capacity = capacityProblem(plan, await seatsUsed(organizationId, tx));
  if (capacity) return { reason: capacity, code: "PLAN_LIMIT_BLOCKED" } as const;

  const current = await currentSubscription(organizationId, tx);
  if (
    current?.endsAt &&
    plan.tier <= current.plan.tier &&
    (await tx.subscription.count({
      where: { ...scheduledChange(organizationId), billingCycle: { not: null } },
    }))
  )
    return { reason: queueProblem, code: "PAID_CHANGE_SCHEDULED" } as const;

  const subscription = await applyPlan(tx, organizationId, plan, payment.billingCycle);
  const isScheduled = subscription.startsAt > new Date();
  await audit(tx, {
    organizationId,
    actorId,
    action: "payment.succeeded",
    message: `Payment received: ${plan.name} ${isScheduled ? "starts when the current period ends" : "plan activated"}`,
  });
  return { subscriptionId: subscription.id } as const;
}

/**
 * Records a captured payment once. It may need a later step to apply the plan.
 */
async function settle(
  tx: Tx,
  found: Pick<Payment, "organizationId" | "id">,
  remote: RazorpayPayment,
  actorId: string | null,
) {
  await lockOrg(tx, found.organizationId);
  // Read again now that we hold the lock: another request may have settled it while we waited.
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: found.id } });
  if (payment.status === "PAID") return settled(payment, true);

  if (remote.status !== "captured") throw conflict("This payment has not been completed.", "PAYMENT_NOT_CAPTURED");
  if (remote.amount !== payment.amount || remote.currency !== payment.currency)
    throw conflict("The paid amount does not match the order.", "AMOUNT_MISMATCH");

  const planChange = await applyPaidPlan(tx, payment, actorId);
  if (planChange.reason)
    await audit(tx, {
      organizationId: payment.organizationId,
      actorId,
      action: "payment.plan_pending",
      message: `Payment received. Plan change pending. ${planChange.reason}`,
    });
  const paid = await tx.payment.update({
    where: { id: payment.id },
    data: {
      status: "PAID",
      razorpayPaymentId: remote.id,
      paidAt: new Date(),
      failureReason: planChange.reason ?? null,
      subscriptionId: planChange.subscriptionId ?? null,
    },
  });
  return settled(paid, false);
}

/** Applies a previously captured order from Billing once its plan fits. No new charge is made. */
export async function reconcilePayment(ctx: OrgContext, razorpayOrderId: string) {
  return db.$transaction(async (tx) => {
    await lockOrg(tx, ctx.organizationId);
    const payment = await tx.payment.findFirst({
      where: { razorpayOrderId, organizationId: ctx.organizationId, status: "PAID" },
    });
    if (!payment) throw notFound("Paid payment");
    if (payment.subscriptionId) return settled(payment, true);
    if (!payment.failureReason || !payment.razorpayPaymentId || !payment.paidAt) throw notFound("Pending plan change");

    const result = await applyPaidPlan(tx, payment, ctx.userId);
    if (result.reason) throw conflict(result.reason, result.code);
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: { subscriptionId: result.subscriptionId, failureReason: null },
    });
    return settled(updated, false);
  });
}

/** The user closed the checkout. Harmless if untrue: a verified payment still settles the order later. */
export async function cancelPayment(ctx: OrgContext, razorpayOrderId: string) {
  await db.$transaction(async (tx) => {
    await lockOrg(tx, ctx.organizationId);
    const { count } = await tx.payment.updateMany({
      where: { razorpayOrderId, organizationId: ctx.organizationId, status: "CREATED" },
      data: { status: "CANCELLED", failureReason: "Checkout closed before payment" },
    });
    if (!count) throw notFound("Pending payment");
  });
}

type WebhookPayload = { event: string; payload?: { payment?: { entity?: RazorpayPayment } } };

/** Verifies and applies a Razorpay event, at most once each. @throws 401 on a bad signature. */
export async function handleWebhook(rawBody: string, signature: string | null) {
  if (!signature || !isValidWebhookSignature(rawBody, signature))
    throw new AppError(401, "INVALID_SIGNATURE", "Invalid webhook signature.");
  const { event, payload } = JSON.parse(rawBody) as WebhookPayload;
  const remote = payload?.payment?.entity;

  return db.$transaction(async (tx) => {
    // Claim the authenticated body, so retries remain duplicates even if delivery metadata changes.
    const { count } = await tx.webhookEvent.createMany({
      data: { id: sha256(rawBody), type: event },
      skipDuplicates: true,
    });
    if (!count) return { status: "duplicate" };
    // The Razorpay account may be shared with other apps, so ignore orders that are not ours.
    if (!remote) return { status: "ignored" };
    const payment = await tx.payment.findUnique({
      where: { razorpayOrderId: remote.order_id },
      select: { id: true, organizationId: true, planId: true },
    });
    if (!payment) return { status: "ignored" };

    if (event === "payment.captured" || event === "order.paid") {
      await settle(tx, payment, remote, null);
    } else if (event === "payment.failed") {
      await lockOrg(tx, payment.organizationId);
      const failureReason = remote.error_description ?? "Payment failed";
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { not: "PAID" }, NOT: { status: "FAILED", failureReason } },
        data: { status: "FAILED", failureReason },
      });
      if (count) {
        const plan = await tx.plan.findUniqueOrThrow({ where: { id: payment.planId }, select: { name: true } });
        await audit(tx, {
          organizationId: payment.organizationId,
          actorId: null,
          action: "payment.failed",
          message: `Payment failed: ${plan.name} plan`,
        });
      }
    } else return { status: "ignored" };
    return { status: "processed" };
  });
}

/** The organization's payments, newest first. */
export async function listPayments(organizationId: string, paging: { skip: number; take: number }) {
  const where = { organizationId };
  const [items, total] = await Promise.all([
    db.payment.findMany({
      where,
      ...paging,
      include: { plan: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    db.payment.count({ where }),
  ]);
  return { items, total };
}
