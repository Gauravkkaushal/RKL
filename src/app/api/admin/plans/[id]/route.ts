import { planSchema, planStatusSchema } from "@/lib/schemas";
import { adminRoute, readBody } from "@/server/http";
import { setPlanActive, updatePlan } from "@/server/services/admin";

export const PUT = adminRoute(async (ctx, req, { id }) => updatePlan(ctx, id, await readBody(req, planSchema)));
export const PATCH = adminRoute(async (ctx, req, { id }) =>
  setPlanActive(ctx, id, (await readBody(req, planStatusSchema)).isActive),
);
