import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { PASSWORD, addMember, buyPlan, call, registerOrg } from "./helpers";

const invite = (email: string, role = "MEMBER") => ({ name: "New Person", email, role });

describe("team", () => {
  test("#3 an added member is linked to the right organization with the assigned role", async () => {
    const a = await registerOrg("a");
    const { membership, get } = await addMember(a, "manager@a.test", "MANAGER");
    expect(membership).toMatchObject({ organizationId: a.orgId, role: "MANAGER", status: "ACTIVE" });
    expect((await get("/api/team")).status).toBe(200);
  });

  test("#4 the plan's member limit is enforced and existing data stays intact", async () => {
    const a = await registerOrg("a"); // Free: 3 seats
    await addMember(a, "one@a.test");
    expect((await a.post("/api/team/invitations", invite("two@a.test"))).status).toBe(201); // a pending invite holds a seat
    const res = await a.post("/api/team/invitations", invite("three@a.test"));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PLAN_LIMIT_BLOCKED");
    const team = (await a.get("/api/team")).body;
    expect([team.members.length, team.invitations.length]).toEqual([2, 1]);

    await buyPlan(a, "pro");
    expect((await a.post("/api/team/invitations", invite("three@a.test"))).status).toBe(201);
  });

  test("simultaneous invites cannot exceed the limit", async () => {
    const a = await registerOrg("a");
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => a.post("/api/team/invitations", invite(`p${n}@a.test`))),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
  });

  test("reactivating a member needs a free seat too", async () => {
    const a = await registerOrg("a");
    const one = await addMember(a, "one@a.test");
    await a.patch(`/api/team/${one.membership.id}`, { status: "INACTIVE" });
    await addMember(a, "two@a.test");
    await addMember(a, "three@a.test");
    const res = await a.patch(`/api/team/${one.membership.id}`, { status: "ACTIVE" });
    expect(res.body.error.code).toBe("PLAN_LIMIT_BLOCKED");
  });

  test("deactivating or removing a member ends their access at once", async () => {
    const a = await registerOrg("a");
    const one = await addMember(a, "one@a.test");
    const two = await addMember(a, "two@a.test");
    await a.post("/api/tasks", { title: "Two's task", assigneeId: two.membership.userId });
    await a.patch(`/api/team/${one.membership.id}`, { status: "INACTIVE" });
    await a.del(`/api/team/${two.membership.id}`);
    expect((await one.get("/api/organization")).status).toBe(401);
    expect((await two.get("/api/organization")).status).toBe(401);
    const login = await call("POST", "/api/auth/login", { body: { email: "one@a.test", password: PASSWORD } });
    expect(login.status).toBe(403);
    expect((await a.get("/api/tasks")).body).toMatchObject([{ title: "Two's task", assigneeId: null }]);
  });

  test("a role change applies to the member's very next request", async () => {
    const a = await registerOrg("a");
    const one = await addMember(a, "one@a.test");
    expect((await one.get("/api/team")).status).toBe(403);
    await a.patch(`/api/team/${one.membership.id}`, { role: "MANAGER", name: "Renamed One" });
    expect((await one.get("/api/team")).status).toBe(200);
  });

  test("a manager sees the team and billing but cannot change members, the plan or the organization", async () => {
    const a = await registerOrg("a");
    const m = await addMember(a, "manager@a.test", "MANAGER");
    for (const path of ["/api/team", "/api/payments", "/api/subscription"])
      expect((await m.get(path)).status, path).toBe(200);
    expect((await m.post("/api/team/invitations", invite("x@a.test"))).status).toBe(403);
    expect((await m.patch(`/api/team/${m.membership.id}`, { role: "MEMBER" })).status).toBe(403);
    expect((await m.post("/api/subscription", { planId: "free" })).status).toBe(403);
    expect((await m.post("/api/payments/orders", { planId: "pro", billingCycle: "MONTHLY" })).status).toBe(403);
    expect((await m.patch("/api/organization", { name: "Nope" })).status).toBe(403);
  });

  test("nobody can be made an Organization Admin", async () => {
    const a = await registerOrg("a");
    const one = await addMember(a, "one@a.test");
    expect((await a.post("/api/team/invitations", invite("x@a.test", "ORG_ADMIN"))).status).toBe(400);
    for (const role of ["ORG_ADMIN", "MASTER_ADMIN"])
      expect((await a.patch(`/api/team/${one.membership.id}`, { role })).status, role).toBe(400);
  });

  test("an admin cannot lock themselves out", async () => {
    const a = await registerOrg("a");
    const own = await db.membership.findFirstOrThrow({ where: { organizationId: a.orgId } });
    expect((await a.patch(`/api/team/${own.id}`, { role: "MEMBER" })).status).toBe(409);
    expect((await a.del(`/api/team/${own.id}`)).status).toBe(409);
  });

  test("two admins demoting each other at once still leaves one admin", async () => {
    const a = await registerOrg("a");
    const second = await addMember(a, "second@a.test");
    await db.membership.update({ where: { id: second.membership.id }, data: { role: "ORG_ADMIN" } });
    const first = await db.membership.findFirstOrThrow({ where: { user: { email: "admin@a.test" } } });
    await Promise.all([
      a.patch(`/api/team/${second.membership.id}`, { role: "MEMBER" }),
      second.patch(`/api/team/${first.id}`, { role: "MEMBER" }),
    ]);
    expect(await db.membership.count({ where: { organizationId: a.orgId, role: "ORG_ADMIN" } })).toBe(1);
  });
});

describe("invitations", () => {
  test("work once, only until they expire, and never expose the stored hash", async () => {
    const a = await registerOrg("a");
    const res = await a.post("/api/team/invitations", invite("one@a.test"));
    expect(res.body.invitation).not.toHaveProperty("tokenHash");
    const body = { token: new URL(res.body.inviteUrl).searchParams.get("token"), password: PASSWORD };
    const accept = () => call("POST", "/api/auth/accept-invite", { body });
    await db.invitation.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await accept()).status).toBe(400);
    await db.invitation.updateMany({ data: { expiresAt: new Date(Date.now() + 60_000) } });
    expect((await accept()).status).toBe(201);
    expect((await accept()).status).toBe(400);
  });

  test("a revoked one stops working, frees its seat and is logged", async () => {
    const a = await registerOrg("a");
    const { body } = await a.post("/api/team/invitations", invite("one@a.test"));
    expect((await a.del(`/api/team/invitations/${body.invitation.id}`)).status).toBe(200);
    const token = new URL(body.inviteUrl).searchParams.get("token");
    expect((await call("POST", "/api/auth/accept-invite", { body: { token, password: PASSWORD } })).status).toBe(400);
    expect((await a.get("/api/organization")).body.seatsUsed).toBe(1);
    expect(await db.auditLog.count({ where: { action: "member.invite_revoked", organizationId: a.orgId } })).toBe(1);
  });

  test("cannot poach someone who already belongs to another organization", async () => {
    const a = await registerOrg("a");
    await registerOrg("b");
    expect((await a.post("/api/team/invitations", invite("admin@b.test"))).status).toBe(409);
  });

  test("a removed member can be re-invited, but must prove their existing password", async () => {
    const a = await registerOrg("a");
    const one = await addMember(a, "one@a.test");
    await a.del(`/api/team/${one.membership.id}`);
    const res = await a.post("/api/team/invitations", invite("one@a.test"));
    const token = new URL(res.body.inviteUrl).searchParams.get("token");
    const accept = (password: string) => call("POST", "/api/auth/accept-invite", { body: { token, password } });
    expect((await accept("Takeover10")).status).toBe(401);
    expect((await accept(PASSWORD)).status).toBe(201);
  });

  test("an account can join one workspace when accepting overlapping invitations", async () => {
    const a = await registerOrg("a");
    const b = await registerOrg("b");
    const email = "one@a.test";
    const member = await addMember(a, email);
    expect((await a.del(`/api/team/${member.membership.id}`)).status).toBe(200);
    const offers = await Promise.all([
      a.post("/api/team/invitations", invite(email)),
      b.post("/api/team/invitations", invite(email)),
    ]);
    expect(offers.map(({ status }) => status)).toEqual([201, 201]);

    const replies = await Promise.all(
      offers.map(({ body }) => {
        const token = new URL(body.inviteUrl).searchParams.get("token");
        return call("POST", "/api/auth/accept-invite", { body: { token, password: PASSWORD } });
      }),
    );
    expect(replies.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await db.membership.count({ where: { userId: member.membership.userId } })).toBe(1);
  });
});
