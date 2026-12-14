import { expect, test } from "vitest";
import { taskFormPayload } from "@/app/(workspace)/tasks/task-forms";
import { db } from "@/server/db";
import { orgContext } from "@/server/session";
import { recentOpenTasks } from "@/server/services/tasks";
import { addMember, buyPlan, registerOrg } from "./helpers";

test("renaming a task preserves its inactive assignee and explicit unassignment still works", async () => {
  const org = await registerOrg("workspace");
  const person = await addMember(org, "person@workspace.test");
  const { id, userId } = person.membership;
  const task = await org.post("/api/tasks", { title: "Assigned task", assigneeId: userId });
  expect(task.status).toBe(201);
  expect((await org.patch(`/api/team/${id}`, { status: "INACTIVE" })).status).toBe(200);

  const form = new FormData();
  form.set("title", "Renamed task");
  form.set("assigneeId", userId);
  const path = `/api/tasks/${task.body.id}`;
  expect((await org.patch(path, taskFormPayload(form, { assigneeId: userId }))).status).toBe(200);
  expect(await db.task.findUniqueOrThrow({ where: { id: task.body.id } })).toMatchObject({
    title: "Renamed task",
    assigneeId: userId,
  });

  form.set("assigneeId", "");
  expect((await org.patch(path, taskFormPayload(form, { assigneeId: userId }))).status).toBe(200);
  expect(await db.task.findUniqueOrThrow({ where: { id: task.body.id } })).toMatchObject({ assigneeId: null });
});

test("removing a member during assignment leaves the task unassigned", async () => {
  const org = await registerOrg("workspace");
  const { membership } = await addMember(org, "person@workspace.test");
  const task = await org.post("/api/tasks", { title: "Concurrent assignment" });
  expect(task.status).toBe(201);

  const [assignment, removal] = await Promise.all([
    org.patch(`/api/tasks/${task.body.id}`, { assigneeId: membership.userId }),
    org.del(`/api/team/${membership.id}`),
  ]);
  expect([200, 422]).toContain(assignment.status);
  expect(removal.status).toBe(200);
  expect(await db.task.findUniqueOrThrow({ where: { id: task.body.id } })).toMatchObject({ assigneeId: null });
});

test("task pages and dashboard previews keep member scope and stable ordering", async () => {
  const org = await registerOrg("workspace");
  const person = await addMember(org, "person@workspace.test");
  const createdAt = new Date("2026-01-01T00:00:00Z");
  await db.task.createMany({
    data: [
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `open-${i}`,
        title: `Open ${i}`,
        organizationId: org.orgId,
        assigneeId: person.membership.userId,
        createdAt,
      })),
      { id: "other", title: "Unassigned", organizationId: org.orgId, createdAt },
      {
        id: "done",
        title: "Finished",
        organizationId: org.orgId,
        assigneeId: person.membership.userId,
        status: "DONE",
        createdAt: new Date("2026-01-02T00:00:00Z"),
      },
    ],
  });
  const result = await person.get("/api/tasks?page=2&pageSize=2");
  expect(result.status).toBe(200);
  expect(result.meta).toEqual({ page: 2, pageSize: 2, total: 8 });
  expect(result.body.map((t: { id: string }) => t.id)).toEqual(["open-5", "open-4"]);
  const ctx = await orgContext(person.cookie.split("=")[1], "task:read");
  expect((await recentOpenTasks(ctx)).map((t) => t.id)).toEqual(["open-6", "open-5", "open-4", "open-3", "open-2"]);
});

test("activity pages and CSV retain entries after the first 500", async () => {
  const org = await registerOrg("workspace");
  await buyPlan(org, "business");
  const createdAt = new Date("2026-01-01T00:00:00Z");
  await db.auditLog.createMany({
    data: Array.from({ length: 502 }, (_, i) => ({
      id: `audit-${String(i).padStart(3, "0")}`,
      organizationId: org.orgId,
      action: "workspace.test",
      message: `Entry ${i}`,
      createdAt,
    })),
  });
  const total = await db.auditLog.count({ where: { organizationId: org.orgId } });
  const page = await org.get("/api/activity?page=11&pageSize=50");
  expect(page.status).toBe(200);
  expect(page.meta).toEqual({ page: 11, pageSize: 50, total });
  expect(page.body.at(-1)).toMatchObject({ message: "Entry 0" });

  const csv = await org.get("/api/activity/export");
  expect(csv.status).toBe(200);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const rows = csv.body.split("\r\n") as string[];
  expect(rows).toHaveLength(total + 1);
  expect(rows.filter((row) => row.includes('"workspace.test"'))).toHaveLength(502);
  expect(rows.at(-1)).toContain('"Entry 0"');
});

test("billing list pages preserve totals and always include the current subscription", async () => {
  const org = await registerOrg("workspace");
  await buyPlan(org, "pro");
  await buyPlan(org, "business");

  const payments = await org.get("/api/payments?page=2&pageSize=1");
  expect(payments.status).toBe(200);
  expect(payments.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
  expect(payments.body).toHaveLength(1);
  expect(payments.body[0].plan.name).toBe("Pro");

  const subscription = await org.get("/api/subscription?page=3&pageSize=1");
  expect(subscription.status).toBe(200);
  expect(subscription.meta).toEqual({ page: 3, pageSize: 1, total: 3 });
  expect(subscription.body.current.plan.id).toBe("business");
  expect(subscription.body.history).toHaveLength(1);
  expect(subscription.body.history[0].plan.id).toBe("free");
});
