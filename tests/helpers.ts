import { createHmac, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { hashPassword } from "@/server/crypto";
import { db } from "@/server/db";

// The tests call the real route handlers against a real PostgreSQL database.
// Only Razorpay's HTTP API and the mail transport are replaced.

const routes = import.meta.glob<Record<string, (req: NextRequest, ctx: unknown) => Promise<Response>>>(
  "../src/app/api/**/route.ts",
  { eager: true },
);
const table = Object.entries(routes).map(([file, module]) => {
  const pattern = file.replace("../src/app", "").replace("/route.ts", "");
  const regex = new RegExp(`^${pattern.replace(/\[(\w+)\]/g, "(?<$1>[^/]+)")}$`);
  return { regex, module, isDynamic: pattern.includes("[") };
});
// Like Next.js, prefer a static route over a dynamic one.
table.sort((a, b) => Number(a.isDynamic) - Number(b.isDynamic));

// The shape differs for every endpoint, and these tests assert on it themselves.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Reply = { status: number; body: any; meta?: unknown; headers: Headers; cookie?: string };

/** Work the app does after replying, which the tests wait for. */
export const background: unknown[] = [];

export async function call(
  method: string,
  path: string,
  { body, cookie, headers = {} }: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
): Promise<Reply> {
  const url = new URL(path, "http://localhost:3000");
  const route = table.find((r) => r.regex.test(url.pathname));
  const handler = route?.module[method];
  if (!handler) throw new Error(`No route for ${method} ${path}`);
  const req = new NextRequest(url, {
    method,
    headers: { host: "localhost:3000", "x-requested-with": "fetch", ...(cookie && { cookie }), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await handler(req, { params: Promise.resolve(route!.regex.exec(url.pathname)!.groups ?? {}) });
  while (background.length) await background.shift();
  const text = await res.text();
  const json = res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : { data: text };
  return {
    status: res.status,
    body: "data" in json ? json.data : json,
    meta: json.meta,
    headers: res.headers,
    cookie: res.headers.get("set-cookie")?.split(";")[0],
  };
}

export const PASSWORD = "Passw0rd10";

/** Registers an organization through the API and returns a client signed in as its admin. */
export async function registerOrg(label: string) {
  const email = `admin@${label}.test`;
  const res = await call("POST", "/api/auth/register", {
    body: { name: `${label} Admin`, email, password: PASSWORD, organizationName: `${label} Org` },
  });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  const org = await db.organization.findFirstOrThrow({ where: { memberships: { some: { user: { email } } } } });
  return { ...client(res.cookie!), email, orgId: org.id };
}

export function client(cookie: string) {
  return {
    cookie,
    get: (path: string) => call("GET", path, { cookie }),
    post: (path: string, body: unknown = {}) => call("POST", path, { cookie, body }),
    patch: (path: string, body: unknown) => call("PATCH", path, { cookie, body }),
    put: (path: string, body: unknown) => call("PUT", path, { cookie, body }),
    del: (path: string) => call("DELETE", path, { cookie }),
  };
}
export type Client = ReturnType<typeof client>;

/** Invites someone, accepts as them, and returns a client signed in as the new member. */
export async function addMember(admin: Client, email: string, role = "MEMBER") {
  const invite = await admin.post("/api/team/invitations", { name: "New Person", email, role });
  if (invite.status !== 201) throw new Error(JSON.stringify(invite.body));
  const token = new URL(invite.body.inviteUrl).searchParams.get("token");
  const res = await call("POST", "/api/auth/accept-invite", { body: { token, password: PASSWORD } });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  const membership = await db.membership.findFirstOrThrow({ where: { user: { email } } });
  return { ...client(res.cookie!), membership };
}

export async function masterAdmin() {
  const email = "master@platform.test";
  await db.user.create({
    data: { email, name: "Master", passwordHash: await hashPassword(PASSWORD), isPlatformAdmin: true },
  });
  const res = await call("POST", "/api/auth/login", { body: { email, password: PASSWORD } });
  return client(res.cookie!);
}

export const outbox: { to: string; subject: string; text: string }[] = [];

/** Stand-in for Razorpay's REST API: orders and payments, as the gateway itself would report them. */
export const fakeRazorpay = {
  orders: new Map<string, { amount: number; currency: string }>(),
  payments: new Map<string, Record<string, unknown>>(),
  captures: 0,
  reset() {
    this.orders.clear();
    this.payments.clear();
    this.captures = 0;
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      const path = new URL(url).pathname.replace("/v1", "");
      const body = init?.body ? JSON.parse(init.body) : undefined;
      if (path === "/orders") {
        const id = `order_${randomUUID()}`;
        this.orders.set(id, body);
        return Response.json({ id });
      }
      const [, , id, action] = path.split("/");
      const payment = this.payments.get(id!);
      if (!payment) return Response.json({ error: "not found" }, { status: 400 });
      if (action === "capture") {
        this.captures++;
        payment.status = "captured";
      }
      return Response.json(payment);
    });
  },
  /** The customer pays an order in the checkout window. */
  pay(orderId: string, overrides: Record<string, unknown> = {}) {
    const order = this.orders.get(orderId)!;
    const payment = {
      id: `pay_${randomUUID()}`,
      order_id: orderId,
      amount: order.amount,
      currency: order.currency,
      status: "captured",
      ...overrides,
    };
    this.payments.set(payment.id, payment);
    return payment;
  },
};

const hmac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("hex");

/** What Razorpay Checkout hands to the browser after a successful payment. */
export const checkoutResponse = (payment: { id: string; order_id: string }) => ({
  razorpay_order_id: payment.order_id,
  razorpay_payment_id: payment.id,
  razorpay_signature: hmac(`${payment.order_id}|${payment.id}`, "test-key-secret"),
});

export function webhook(
  event: string,
  payment: object,
  { eventId = `evt_${randomUUID()}`, secret = "test-webhook-secret" } = {},
) {
  const body = JSON.stringify({ event, payload: { payment: { entity: payment } } });
  return call("POST", "/api/webhooks/razorpay", {
    body,
    headers: { "x-razorpay-signature": hmac(body, secret), "x-razorpay-event-id": eventId },
  });
}

/** Runs the full happy path: order, checkout, server-side verification. */
export async function buyPlan(admin: Client, planId: string, billingCycle = "MONTHLY") {
  const order = await admin.post("/api/payments/orders", { planId, billingCycle });
  if (order.status !== 201) throw new Error(JSON.stringify(order.body));
  const payment = fakeRazorpay.pay(order.body.orderId);
  const verified = await admin.post("/api/payments/verify", checkoutResponse(payment));
  return { order, payment, verified };
}

export const currentPlan = async (admin: Client) => (await admin.get("/api/subscription")).body.current?.plan.id;
