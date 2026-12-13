import { describe, expect, test, vi } from "vitest";
import { db } from "@/server/db";
import { randomBytes, scryptSync } from "node:crypto";
import { PASSWORD, addMember, call, outbox, registerOrg } from "./helpers";

const user = (email: string) => db.user.findUniqueOrThrow({ where: { email }, omit: { passwordHash: false } });

describe("registration", () => {
  test("#1 registering creates the organization and its first Organization Admin", async () => {
    const a = await registerOrg("a");
    const membership = await db.membership.findFirstOrThrow({
      where: { organizationId: a.orgId },
      include: { user: true },
    });
    expect(membership).toMatchObject({
      role: "ORG_ADMIN",
      status: "ACTIVE",
      user: { email: "admin@a.test", isPlatformAdmin: false },
    });
    expect((await a.get("/api/organization")).body).toMatchObject({
      organization: { name: "a Org" },
      memberCount: 1,
      subscription: { plan: { name: "Free" } },
    });
  });

  test("#2 a second organization is a separate tenant that shares nothing", async () => {
    const a = await registerOrg("a");
    const b = await registerOrg("b");
    expect(a.orgId).not.toBe(b.orgId);
    await a.post("/api/tasks", { title: "Secret A task", assigneeId: null });
    expect((await b.get("/api/tasks")).body).toEqual([]);
    expect((await b.get("/api/team")).body.members.map((m: { user: { email: string } }) => m.user.email)).toEqual([
      "admin@b.test",
    ]);
    expect(JSON.stringify((await b.get("/api/organization")).body)).not.toContain(a.orgId);
  });

  test("is all-or-nothing: a duplicate email leaves no stray organization", async () => {
    await registerOrg("a");
    const res = await call("POST", "/api/auth/register", {
      body: { name: "Other", email: "ADMIN@a.test", password: PASSWORD, organizationName: "Stray" },
    });
    expect(res.status).toBe(409);
    expect(await db.organization.count()).toBe(1);
  });

  test("refuses an attempt to self-assign Master Admin or another organization", async () => {
    const a = await registerOrg("a");
    const res = await call("POST", "/api/auth/register", {
      body: {
        name: "Mallory",
        email: "m@evil.test",
        password: PASSWORD,
        organizationName: "Evil",
        isPlatformAdmin: true,
        role: "MASTER_ADMIN",
        organizationId: a.orgId,
      },
    });
    expect(res.status).toBe(400);
    expect(await db.user.count()).toBe(1);
    expect((await a.get("/api/admin/overview")).status).toBe(403);
  });

  test("returns field-level validation errors", async () => {
    const res = await call("POST", "/api/auth/register", {
      body: { name: "x", email: "nope", password: "short", organizationName: "" },
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(["email", "name", "organizationName", "password"]);
  });
});

describe("sessions", () => {
  test("passwords are stored only as salted hashes", async () => {
    await registerOrg("a");
    await registerOrg("b");
    const [x, y] = [await user("admin@a.test"), await user("admin@b.test")];
    expect(x.passwordHash).toMatch(/^\$argon2id\$/);
    expect(x.passwordHash).not.toBe(y.passwordHash);
  });

  test("an account with an older hash can still log in, and is moved to the current one", async () => {
    await registerOrg("a");
    const salt = randomBytes(16);
    const key = scryptSync(PASSWORD, salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    await db.user.updateMany({ data: { passwordHash: `${salt.toString("hex")}:${key.toString("hex")}` } });
    const login = (password: string) => call("POST", "/api/auth/login", { body: { email: "admin@a.test", password } });
    expect((await login("Wrong12345")).status).toBe(401);
    expect((await login(PASSWORD)).status).toBe(200);
    expect((await user("admin@a.test")).passwordHash).toMatch(/^\$argon2id\$/);
    expect((await login(PASSWORD)).status).toBe(200);
  });

  test("login works, and wrong password and unknown email look identical", async () => {
    await registerOrg("a");
    const login = (email: string, password: string) => call("POST", "/api/auth/login", { body: { email, password } });
    expect((await login("admin@a.test", PASSWORD)).status).toBe(200);
    const [wrong, unknown] = [await login("admin@a.test", "Wrong12345"), await login("ghost@a.test", "Wrong12345")];
    expect(wrong.status).toBe(401);
    expect({ ...unknown, headers: null }).toEqual({ ...wrong, headers: null });
  });

  test("logout ends the session on the server, not just in the browser", async () => {
    const a = await registerOrg("a");
    expect((await a.post("/api/auth/logout")).status).toBe(200);
    expect((await a.get("/api/organization")).status).toBe(401);
  });

  test("protected APIs refuse missing and forged sessions", async () => {
    expect((await call("GET", "/api/organization")).status).toBe(401);
    expect((await call("GET", "/api/organization", { cookie: "session=forged" })).status).toBe(401);
    expect((await call("GET", "/api/admin/overview")).status).toBe(401);
  });

  test("expired sessions are refused", async () => {
    const a = await registerOrg("a");
    await db.session.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await a.get("/api/organization")).status).toBe(401);
  });

  test("repeated failed logins are rate limited", async () => {
    await registerOrg("a");
    const attempt = () => call("POST", "/api/auth/login", { body: { email: "admin@a.test", password: "Wrong12345" } });
    for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("cross-site writes are refused", async () => {
    const a = await registerOrg("a");
    for (const origin of ["https://evil.example", "null"]) {
      const res = await call("POST", "/api/tasks", { cookie: a.cookie, body: { title: "CSRF" }, headers: { origin } });
      expect(res.status).toBe(403);
    }
    // What another site's plain form can send: our cookie, without the header only our own pages add.
    const form = await call("POST", "/api/tasks", {
      cookie: a.cookie,
      body: { title: "CSRF" },
      headers: { "x-requested-with": "" },
    });
    expect(form.body.error.code).toBe("BAD_ORIGIN");
  });
});

describe("password reset", () => {
  const request = (email: string) => call("POST", "/api/auth/forgot-password", { body: { email } });
  const reset = (token: string | null, password = "NewPassw0rd1") =>
    call("POST", "/api/auth/reset-password", { body: { token, password } });
  const mailedToken = () => new URL(outbox.at(-1)!.text.match(/http\S+/)![0]).searchParams.get("token");

  test("the emailed link sets a new password once, and ends existing sessions", async () => {
    const a = await registerOrg("a");
    await request("admin@a.test");
    const token = mailedToken();
    expect((await reset(token)).status).toBe(200);
    expect((await reset(token)).status).toBe(400);
    expect((await a.get("/api/organization")).status).toBe(401);
    const login = (password: string) => call("POST", "/api/auth/login", { body: { email: "admin@a.test", password } });
    expect((await login(PASSWORD)).status).toBe(401);
    expect((await login("NewPassw0rd1")).status).toBe(200);
  });

  test("asking again cancels the earlier link", async () => {
    await registerOrg("a");
    await request("admin@a.test");
    const first = mailedToken();
    await request("admin@a.test");
    expect((await reset(first)).status).toBe(400);
    expect((await reset(mailedToken())).status).toBe(200);
  });

  test("overlapping requests leave one valid reset record", async () => {
    const { email } = await registerOrg("a");
    const replies = await Promise.all([request(email), request(email)]);
    expect(replies.map(({ status }) => status)).toEqual([200, 200]);
    expect(await db.passwordResetToken.count({ where: { user: { email } } })).toBe(1);
  });

  test("password reset requires mail configuration for every address", async () => {
    const { email } = await registerOrg("a");
    vi.stubEnv("SMTP_URL", "");
    try {
      const real = await request(email);
      const unknown = await request("ghost@a.test");
      expect(real.status).toBe(503);
      expect([unknown.status, unknown.body]).toEqual([real.status, real.body]);
      expect(outbox).toHaveLength(0);
      expect(await db.passwordResetToken.count()).toBe(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("an expired link is refused", async () => {
    await registerOrg("a");
    await request("admin@a.test");
    await db.passwordResetToken.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await reset(mailedToken())).status).toBe(400);
  });

  test("does not reveal whether an email has an account", async () => {
    await registerOrg("a");
    const [ghost, real] = [await request("ghost@a.test"), await request("admin@a.test")];
    expect([ghost.status, ghost.body]).toEqual([real.status, real.body]);
    expect(outbox).toHaveLength(1);
  });
});

test("#6 a Team Member is refused every restricted action by the server", async () => {
  const a = await registerOrg("a");
  const member = await addMember(a, "member@a.test");
  const { id } = member.membership;
  const replies = await Promise.all([
    member.get("/api/team"),
    member.post("/api/team/invitations", { name: "X Y", email: "x@a.test", role: "MEMBER" }),
    member.patch(`/api/team/${id}`, { role: "ORG_ADMIN" }),
    member.del(`/api/team/${id}`),
    member.patch("/api/organization", { name: "Hacked" }),
    member.post("/api/tasks", { title: "Nope" }),
    member.post("/api/payments/orders", { planId: "pro", billingCycle: "MONTHLY" }),
    member.post("/api/subscription", { planId: "free" }),
    member.get("/api/admin/overview"),
    member.post("/api/admin/plans", {}),
  ]);
  expect(replies.map((r) => r.status)).toEqual(replies.map(() => 403));
  expect((await member.get("/api/organization")).status).toBe(200);
});
