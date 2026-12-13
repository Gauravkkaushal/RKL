import { pageSchema, pageWindow, taskSchema } from "@/lib/schemas";
import { created, listJson, orgRoute, query, readBody } from "@/server/http";
import { createTask, listTasks } from "@/server/services/tasks";

export const GET = orgRoute("task:read", async (ctx, req) => {
  const paging = pageSchema.parse(query(req));
  return listJson(await listTasks(ctx, pageWindow(paging)), paging);
});
export const POST = orgRoute("task:manage", async (ctx, req) =>
  created(await createTask(ctx, await readBody(req, taskSchema))),
);
