import { describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { PASSWORD, addMember, buyPlan, call, currentPlan, masterAdmin, registerOrg } from "./helpers";

const plan = {
  name: "Team",
  description: "For teams",
  tier: 1,
  monthlyPrice: 50000,
  yearlyPrice: 500000,
  currency: "INR",
  features: ["TASKS"],
  maxMembers: 5,
};

describe("Master Admin", () => {
  test("#7 sees platform-wide figures and can reach every management endpoint", async () => {
    const a = await registerOrg("a");
    await registerOrg("b");
    await buyPlan(a, "pro");
    const master = await masterAdmin();
    expect((await master.get("/api/admin/overview")).body).toMatchObject({
      organizations: 2,
      active: 2,
      suspended: 0,
      users: 3,
      activeSubscriptions: 2,
      revenue: [{ currency: "INR", amount: 99900 }],
    });
    for (const path of ["organizations", `organizations/${a.orgId}`, "users", "plans", "payments", "subscriptions"])
      expect((await master.get(`/api/admin/${path}`)).status, path).toBe(200);
  });

  test("can search and filter organizations", async () => {
    const a = await registerOrg("alpha");
    await registerOrg("beta");
    await buyPlan(a, "pro");
    const master = await masterAdmin();
    const names = async (query: string) =>
      (await master.get(`/api/admin/organizations?${query}`)).body.map((o: { name: string }) => o.name);
    expect(await names("q=ALPH")).toEqual(["alpha Org"]);
    expect(await names("q=admin@beta")).toEqual(["beta Org"]);
    expect(await names("planId=pro")).toEqual(["alpha Org"]);
    expect(await names("status=SUSPENDED")).toEqual([]);
    expect(await names("page=-5&status=bogus")).toHaveLength(2);
  });

  test("lists come in pages of at most 50", async () => {
    await registerOrg("a");
    await registerOrg("b");
    const master = await masterAdmin();
    const page = async (query: string) => {
      const res = await master.get(`/api/admin/organizations?${query}`);
      return [res.body.length, res.meta];
    };
    expect(await page("pageSize=1&page=2")).toEqual([1, { page: 2, pageSize: 1, total: 2 }]);
    expect(await page("pageSize=1&page=3")).toEqual([0, { page: 3, pageSize: 1, total: 2 }]);
    expect(await page("pageSize=51")).toEqual([2, { page: 1, pageSize: 20, total: 2 }]);
  });

  test("never receives a password hash", async () => {
    const a = await registerOrg("a");
    const master = await masterAdmin();
    for (const path of ["users", `organizations/${a.orgId}`])
      expect(JSON.stringify((await master.get(`/api/admin/${path}`)).body)).not.toContain("passwordHash");
  });

  test("the area is closed to every organization role, and tenant APIs to the Master Admin", async () => {
    const a = await registerOrg("a");
    const manager = await addMember(a, "manager@a.test", "MANAGER");
    const master = await masterAdmin();
    const paths = [
      "overview",
      "organizations",
      `organizations/${a.orgId}`,
      "users",
      "plans",
      "payments",
      "subscriptions",
    ];
    for (const user of [a, manager])
      for (const path of paths) expect((await user.get(`/api/admin/${path}`)).status, path).toBe(403);
    expect((await a.patch(`/api/admin/organizations/${a.orgId}`, { status: "ACTIVE" })).status).toBe(403);
    expect((await a.post("/api/admin/plans", plan)).status).toBe(403);
    expect((await master.get("/api/tasks")).status).toBe(403);
  });
});

describe("#8 plans", () => {
  test("a created or edited plan is saved and shows up in plan selection", async () => {
    const a = await registerOrg("a");
    const master = await masterAdmin();
    const { status, body } = await master.post("/api/admin/plans", plan);
    expect(status).toBe(201);
    const offered = async () => (await a.get("/api/plans")).body.find((p: { id: string }) => p.id === body.id);
    expect(await offered()).toMatchObject(plan);
    await master.put(`/api/admin/plans/${body.id}`, { ...plan, maxMembers: 7, monthlyPrice: 60000 });
    expect(await offered()).toMatchObject({ maxMembers: 7, monthlyPrice: 60000 });
    await master.patch(`/api/admin/plans/${body.id}`, { isActive: false });
    expect(await offered()).toBeUndefined();
    expect((await a.post("/api/payments/orders", { planId: body.id, billingCycle: "MONTHLY" })).status).toBe(404);
  });

  test("an edited limit is enforced straight away", async () => {
    const a = await registerOrg("a");
    const master = await masterAdmin();
    await master.put("/api/admin/plans/free", {
      ...plan,
      name: "Free",
      monthlyPrice: 0,
      yearlyPrice: 0,
      maxMembers: 1,
    });
    const res = await a.post("/api/team/invitations", { name: "X Y", email: "x@a.test", role: "MEMBER" });
    expect(res.body.error.code).toBe("PLAN_LIMIT_BLOCKED");
  });

  test("invalid and duplicate plans are refused", async () => {
    const master = await masterAdmin();
    const badChanges = [
      { maxMembers: 0 },
      { monthlyPrice: -1 },
      { monthlyPrice: 50 },
      { yearlyPrice: 0 },
      { features: ["FAKE"] },
    ];
    for (const bad of badChanges)
      expect((await master.post("/api/admin/plans", { ...plan, ...bad })).status, JSON.stringify(bad)).toBe(400);
    expect((await master.post("/api/admin/plans", { ...plan, name: "Pro" })).status).toBe(409);
    expect((await master.put("/api/admin/plans/missing", plan)).status).toBe(404);
  });
});

describe("#12 suspension", () => {
  test("a suspended organization loses access until reactivated, and others are unaffected", async () => {
    const a = await registerOrg("a");
    const b = await registerOrg("b");
    const member = await addMember(a, "member@a.test");
    const master = await masterAdmin();
    const set = (status: string) => master.patch(`/api/admin/organizations/${a.orgId}`, { status });

    expect((await set("SUSPENDED")).status).toBe(200);
    expect((await set("SUSPENDED")).status).toBe(409);
    for (const user of [a, member])
      for (const path of ["/api/organization", "/api/tasks", "/api/plans"])
        expect((await user.get(path)).body.error?.code, path).toBe("SUSPENDED");
    expect((await a.post("/api/payments/orders", { planId: "pro", billingCycle: "MONTHLY" })).status).toBe(403);
    expect((await b.get("/api/organization")).status).toBe(200);

    expect((await set("ACTIVE")).status).toBe(200);
    expect((await a.get("/api/organization")).status).toBe(200);
    expect(await currentPlan(a)).toBe("free");
  });

  test("a disabled user is signed out and cannot sign in", async () => {
    const a = await registerOrg("a");
    const master = await masterAdmin();
    const user = await db.user.findUniqueOrThrow({ where: { email: a.email } });
    await master.patch(`/api/admin/users/${user.id}`, { status: "DISABLED" });
    expect((await a.get("/api/organization")).status).toBe(401);
    expect((await call("POST", "/api/auth/login", { body: { email: a.email, password: PASSWORD } })).status).toBe(403);
    const self = await db.user.findFirstOrThrow({ where: { isPlatformAdmin: true } });
    expect((await master.patch(`/api/admin/users/${self.id}`, { status: "DISABLED" })).status).toBe(409);
  });
});
