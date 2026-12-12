import { taskUpdateSchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { deleteTask, updateTask } from "@/server/services/tasks";

export const PATCH = orgRoute("task:update", async (ctx, req, { id }) =>
  updateTask(ctx, id, await readBody(req, taskUpdateSchema)),
);
export const DELETE = orgRoute("task:manage", (ctx, _req, { id }) => deleteTask(ctx, id));
