import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { addMember, buyPlan, checkoutResponse, fakeRazorpay, registerOrg } from "./helpers";

/** Organization A tries to reach organization B's records by every id it could guess. */
describe("#5 cross-tenant access", () => {
  let a: Awaited<ReturnType<typeof registerOrg>>;
  let b: Awaited<ReturnType<typeof registerOrg>>;
  let bMember: Awaited<ReturnType<typeof addMember>>;
  let bTaskId: string;
  let bInviteId: string;

  beforeEach(async () => {
    a = await registerOrg("a");
    b = await registerOrg("b");
    bMember = await addMember(b, "member@b.test");
    bTaskId = (await b.post("/api/tasks", { title: "B secret", assigneeId: bMember.membership.userId })).body.id;
    const invite = await b.post("/api/team/invitations", { name: "Pending", email: "p@b.test", role: "MEMBER" });
    bInviteId = invite.body.invitation.id;
  });

  test("cannot edit, deactivate, promote or remove B's members", async () => {
    const path = `/api/team/${bMember.membership.id}`;
    for (const change of [{ name: "Hacked" }, { status: "INACTIVE" }, { role: "MANAGER" }])
      expect((await a.patch(path, change)).status).toBe(404);
    expect((await a.del(path)).status).toBe(404);
    expect(await db.membership.findUnique({ where: { id: bMember.membership.id } })).toEqual(bMember.membership);
  });

  test("cannot revoke B's invitations", async () => {
    expect((await a.del(`/api/team/invitations/${bInviteId}`)).status).toBe(404);
    expect(await db.invitation.count({ where: { id: bInviteId } })).toBe(1);
  });

  test("cannot update or delete B's tasks, or assign its own tasks to B's members", async () => {
    expect((await a.patch(`/api/tasks/${bTaskId}`, { status: "DONE" })).status).toBe(404);
    expect((await a.del(`/api/tasks/${bTaskId}`)).status).toBe(404);
    expect((await a.post("/api/tasks", { title: "Mine", assigneeId: bMember.membership.userId })).status).toBe(422);
    expect((await db.task.findUniqueOrThrow({ where: { id: bTaskId } })).status).toBe("TODO");
  });

  test("the database itself refuses a task assigned across organizations", async () => {
    await expect(
      db.task.create({ data: { title: "x", organizationId: a.orgId, assigneeId: bMember.membership.userId } }),
    ).rejects.toThrow();
  });

  test("an organization id in the URL is ignored, and one in the body is refused", async () => {
    const list = await a.get(`/api/team?organizationId=${b.orgId}`);
    expect(list.body.members.map((m: { user: { email: string } }) => m.user.email)).toEqual(["admin@a.test"]);
    expect((await a.patch("/api/organization", { organizationId: b.orgId, name: "Renamed" })).status).toBe(400);
    expect((await db.organization.findUniqueOrThrow({ where: { id: b.orgId } })).name).toBe("b Org");
    const task = await a.post("/api/tasks", { title: "Planted", organizationId: b.orgId });
    expect(task.status).toBe(400);
    expect(await db.task.count({ where: { title: "Planted" } })).toBe(0);
  });

  test("cannot see B's payments, or verify or cancel B's orders", async () => {
    await buyPlan(b, "pro");
    expect((await a.get("/api/payments")).body).toEqual([]);
    expect((await a.get("/api/subscription")).body.current.plan.id).toBe("free");

    const order = await b.post("/api/payments/orders", { planId: "business", billingCycle: "MONTHLY" });
    expect((await a.post("/api/payments/cancel", { razorpay_order_id: order.body.orderId })).status).toBe(404);
    const payment = fakeRazorpay.pay(order.body.orderId);
    expect((await a.post("/api/payments/verify", checkoutResponse(payment))).status).toBe(404);
  });

  test("B's data never appears in any list A can read", async () => {
    await buyPlan(a, "business"); // unlocks every feature, so every list is readable
    const lists = ["organization", "team", "tasks", "activity", "activity/export", "subscription", "payments"];
    for (const path of lists) {
      const res = await a.get(`/api/${path}`);
      expect(res.status, path).toBe(200);
      expect(JSON.stringify(res.body), path).not.toMatch(new RegExp(`${b.orgId}|b\\.test|B secret`));
    }
  });

  test("a team member sees and updates only their own tasks inside their organization", async () => {
    await b.post("/api/tasks", { title: "For the admin" });
    const other = (await b.get("/api/tasks")).body.find((t: { title: string }) => t.title === "For the admin");
    expect((await bMember.get("/api/tasks")).body.map((t: { title: string }) => t.title)).toEqual(["B secret"]);
    expect((await bMember.patch(`/api/tasks/${other.id}`, { status: "DONE" })).status).toBe(404);
    expect((await bMember.patch(`/api/tasks/${bTaskId}`, { status: "DONE" })).status).toBe(200);
    expect((await bMember.patch(`/api/tasks/${bTaskId}`, { title: "Renamed" })).status).toBe(403);
  });
});
