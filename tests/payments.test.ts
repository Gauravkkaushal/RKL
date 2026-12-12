import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { addCycle } from "@/server/services/subscriptions";
import { addMember, buyPlan, checkoutResponse, currentPlan, fakeRazorpay, registerOrg, webhook } from "./helpers";

const order = { planId: "pro", billingCycle: "MONTHLY" };
const paidSubscriptions = () => db.subscription.count({ where: { billingCycle: { not: null } } });

async function orgWithOrder(body = order) {
  const a = await registerOrg("a");
  return { a, orderId: (await a.post("/api/payments/orders", body)).body.orderId as string };
}

describe("successful payment", () => {
  test("#9 a verified payment activates exactly the plan that was bought", async () => {
    const a = await registerOrg("a");
    const { payment, verified } = await buyPlan(a, "pro");
    expect(verified).toMatchObject({ status: 200, body: { status: "PAID", alreadyProcessed: false } });
    const { current } = (await a.get("/api/subscription")).body;
    expect(current).toMatchObject({ plan: { id: "pro" }, billingCycle: "MONTHLY" });
    expect(new Date(current.endsAt)).toEqual(addCycle(new Date(current.startsAt), "MONTHLY"));
    expect(await db.payment.findFirst()).toMatchObject({
      organizationId: a.orgId,
      planId: "pro",
      amount: 99900,
      currency: "INR",
      status: "PAID",
      razorpayOrderId: payment.order_id,
      razorpayPaymentId: payment.id,
      subscriptionId: current.id,
    });
  });

  test("the amount is set by the server; a price sent by the browser is refused", async () => {
    const a = await registerOrg("a");
    const body = { ...order, billingCycle: "YEARLY" };
    expect((await a.post("/api/payments/orders", { ...body, amount: 1, currency: "USD" })).status).toBe(400);
    const res = await a.post("/api/payments/orders", body);
    expect(res.body).toMatchObject({ amount: 999900, currency: "INR" });
    expect(fakeRazorpay.orders.get(res.body.orderId)).toMatchObject({ amount: 999900, currency: "INR" });
    expect(JSON.stringify(res.body)).not.toContain("test-key-secret");
  });

  test("an authorized payment is captured before anything is activated", async () => {
    const { a, orderId } = await orgWithOrder();
    const payment = fakeRazorpay.pay(orderId, { status: "authorized" });
    await a.post("/api/payments/verify", checkoutResponse(payment));
    expect(fakeRazorpay.captures).toBe(1);
    expect(await currentPlan(a)).toBe("pro");
  });

  test("the webhook alone activates the plan when the browser never comes back", async () => {
    const { a, orderId } = await orgWithOrder();
    expect((await webhook("payment.captured", fakeRazorpay.pay(orderId))).body).toEqual({ status: "processed" });
    expect(await currentPlan(a)).toBe("pro");
  });
});

describe("#10 unpaid, failed and forged payments never activate a plan", () => {
  test("choosing a paid plan or opening an order changes nothing", async () => {
    const { a } = await orgWithOrder();
    expect((await a.post("/api/subscription", { planId: "pro" })).status).toBe(402);
    expect(await currentPlan(a)).toBe("free");
  });

  test("a cancelled checkout", async () => {
    const { a, orderId } = await orgWithOrder();
    expect((await a.post("/api/payments/cancel", { razorpay_order_id: orderId })).status).toBe(200);
    expect(await db.payment.findFirst()).toMatchObject({ status: "CANCELLED", subscriptionId: null });
    expect(await currentPlan(a)).toBe("free");
  });

  test("a failed payment", async () => {
    const { a, orderId } = await orgWithOrder();
    const failed = fakeRazorpay.pay(orderId, { status: "failed", error_description: "Card declined" });
    await webhook("payment.failed", failed);
    expect(await db.payment.findFirst()).toMatchObject({ status: "FAILED", failureReason: "Card declined" });
    expect(await db.auditLog.count({ where: { action: "payment.failed", organizationId: a.orgId } })).toBe(1);
    // Even a correctly signed response cannot pass off a failed payment as paid.
    expect((await a.post("/api/payments/verify", checkoutResponse(failed))).body.error.code).toBe(
      "PAYMENT_NOT_CAPTURED",
    );
    expect(await currentPlan(a)).toBe("free");
  });

  test("a forged checkout response", async () => {
    const { a, orderId } = await orgWithOrder();
    const good = checkoutResponse(fakeRazorpay.pay(orderId));
    for (const forged of [
      { ...good, razorpay_signature: "0".repeat(64) },
      { ...good, razorpay_signature: "short" },
      { ...good, razorpay_payment_id: "pay_someone_elses" },
    ])
      expect((await a.post("/api/payments/verify", forged)).body.error.code).toBe("INVALID_SIGNATURE");
    expect(await currentPlan(a)).toBe("free");
  });

  test("a payment for a cheap order cannot be used for an expensive one", async () => {
    const { a, orderId } = await orgWithOrder();
    const dear = (await a.post("/api/payments/orders", { planId: "business", billingCycle: "YEARLY" })).body;
    const response = checkoutResponse(fakeRazorpay.pay(orderId));
    expect((await a.post("/api/payments/verify", { ...response, razorpay_order_id: dear.orderId })).status).toBe(400);
    expect(await currentPlan(a)).toBe("free");
  });

  test("a payment of the wrong amount", async () => {
    const { a, orderId } = await orgWithOrder();
    const payment = fakeRazorpay.pay(orderId, { amount: 100 });
    expect((await a.post("/api/payments/verify", checkoutResponse(payment))).body.error.code).toBe("AMOUNT_MISMATCH");
    expect(await currentPlan(a)).toBe("free");
  });

  test("a webhook with a bad signature", async () => {
    const { a, orderId } = await orgWithOrder();
    expect((await webhook("payment.captured", fakeRazorpay.pay(orderId), { secret: "wrong" })).status).toBe(401);
    expect(await db.webhookEvent.count()).toBe(0);
    expect(await currentPlan(a)).toBe("free");
  });
});

describe("#11 replays", () => {
  test("the same browser callback, repeated and in parallel, applies once", async () => {
    const { a, orderId } = await orgWithOrder();
    const response = checkoutResponse(fakeRazorpay.pay(orderId));
    const replies = await Promise.all(Array.from({ length: 5 }, () => a.post("/api/payments/verify", response)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(replies.filter((r) => !r.body.alreadyProcessed)).toHaveLength(1);
    expect(await paidSubscriptions()).toBe(1);
  });

  test("the same webhook event delivered again is a no-op", async () => {
    const { orderId } = await orgWithOrder();
    const payment = fakeRazorpay.pay(orderId);
    const send = () => webhook("payment.captured", payment, { eventId: "evt_1" });
    const replies = await Promise.all([send(), send(), send()]);
    expect(replies.map((r) => r.body.status).sort()).toEqual(["duplicate", "duplicate", "processed"]);
    expect(await paidSubscriptions()).toBe(1);
  });

  test("the callback and different webhook events for one payment apply once between them", async () => {
    const a = await registerOrg("a");
    const { payment } = await buyPlan(a, "pro");
    expect((await webhook("payment.captured", payment)).status).toBe(200);
    expect((await webhook("order.paid", payment)).status).toBe(200);
    expect(await paidSubscriptions()).toBe(1);
    expect(await db.auditLog.count({ where: { action: "payment.succeeded" } })).toBe(1);
  });

  test("a retry after a failure works, and a late failure event cannot undo a paid order", async () => {
    const { a, orderId } = await orgWithOrder();
    await webhook("payment.failed", fakeRazorpay.pay(orderId, { status: "failed" }));
    await webhook("payment.captured", fakeRazorpay.pay(orderId));
    await webhook("payment.failed", fakeRazorpay.pay(orderId, { status: "failed" }));
    expect(await db.payment.findFirst()).toMatchObject({ status: "PAID" });
    expect(await currentPlan(a)).toBe("pro");
  });
});

describe("plan changes", () => {
  test("an upgrade is immediate and replaces the old plan", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "pro");
    await buyPlan(a, "business");
    expect(await currentPlan(a)).toBe("business");
    const { history } = (await a.get("/api/subscription")).body;
    expect(history.map((s: { status: string }) => s.status)).toEqual(["ACTIVE", "REPLACED", "REPLACED"]);
  });

  test("a paid downgrade waits for the current period to end", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "business");
    await buyPlan(a, "pro");
    expect(await currentPlan(a)).toBe("business");
    const [next, current] = (await a.get("/api/subscription")).body.history;
    expect(next).toMatchObject({ plan: { id: "pro" }, startsAt: current.endsAt });
    expect((await a.post("/api/payments/orders", order)).status).toBe(409); // one paid change at a time
  });

  test("a move to the free plan waits, needs no payment, and can be undone", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "pro");
    expect((await a.post("/api/subscription", { planId: "free" })).status).toBe(201);
    expect(fakeRazorpay.orders.size).toBe(1);
    expect(await currentPlan(a)).toBe("pro");
    expect((await a.del("/api/subscription/scheduled")).status).toBe(200);
    expect((await a.del("/api/subscription/scheduled")).status).toBe(404);
  });

  test("upgrading moves already-paid future time back instead of losing it", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "pro");
    await buyPlan(a, "pro"); // renewal, queued
    await buyPlan(a, "business"); // immediate
    const { history } = (await a.get("/api/subscription")).body;
    const business = history.find((s: { plan: { id: string }; status: string }) => s.plan.id === "business");
    const renewal = history.find(
      (s: { plan: { id: string }; status: string }) => s.plan.id === "pro" && s.status === "ACTIVE",
    );
    expect(renewal.startsAt).toBe(business.endsAt);
  });

  test("a plan too small for the current team is refused", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "pro");
    for (const n of [1, 2, 3]) await addMember(a, `m${n}@a.test`);
    expect((await a.post("/api/subscription", { planId: "free" })).body.error.code).toBe("PLAN_LIMIT_BLOCKED");
  });

  test("an expired subscription makes the workspace read-only until a plan is chosen", async () => {
    const a = await registerOrg("a");
    await buyPlan(a, "pro");
    await db.subscription.updateMany({
      where: { planId: "pro" },
      data: { startsAt: new Date(0), endsAt: new Date(1) },
    });
    const invite = { name: "X Y", email: "x@a.test", role: "MEMBER" };
    expect((await a.get("/api/tasks")).status).toBe(200);
    expect((await a.post("/api/tasks", { title: "Blocked" })).status).toBe(402);
    expect((await a.post("/api/team/invitations", invite)).status).toBe(402);
    await buyPlan(a, "pro");
    expect((await a.post("/api/tasks", { title: "Works again" })).status).toBe(201);
  });

  test("features outside the plan are refused by the server", async () => {
    const a = await registerOrg("a");
    expect((await a.get("/api/activity")).body.error.code).toBe("FEATURE_NOT_IN_PLAN");
    await buyPlan(a, "pro");
    expect((await a.get("/api/activity")).status).toBe(200);
    expect((await a.get("/api/activity/export")).status).toBe(403);
  });

  test("the database refuses overlapping live subscriptions", async () => {
    const { orgId: organizationId } = await registerOrg("a");
    const endsAt = new Date(Date.now() + 1e9);
    await expect(
      db.subscription.create({
        data: { organizationId, planId: "pro", billingCycle: "MONTHLY", startsAt: new Date(), endsAt },
      }),
    ).rejects.toThrow();
  });

  test("a billing cycle ends on a real date", () => {
    const end = (from: string, cycle: "MONTHLY" | "YEARLY") =>
      addCycle(new Date(from), cycle).toISOString().slice(0, 10);
    expect(end("2027-01-31", "MONTHLY")).toBe("2027-02-28");
    expect(end("2027-12-15", "MONTHLY")).toBe("2028-01-15");
    expect(end("2028-02-29", "YEARLY")).toBe("2029-02-28");
  });
});
