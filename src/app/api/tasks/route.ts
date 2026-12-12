import { taskSchema } from "@/lib/schemas";
import { created, orgRoute, pageOf, readBody } from "@/server/http";
import { createTask, listTasks } from "@/server/services/tasks";

export const GET = orgRoute("task:read", async (ctx, req) => pageOf(req, await listTasks(ctx)));
export const POST = orgRoute("task:manage", async (ctx, req) =>
  created(await createTask(ctx, await readBody(req, taskSchema))),
);
