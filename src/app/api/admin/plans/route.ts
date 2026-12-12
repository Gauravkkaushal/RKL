import { planSchema } from "@/lib/schemas";
import { adminRoute, created, readBody } from "@/server/http";
import { createPlan, listPlans } from "@/server/services/admin";

export const GET = adminRoute(listPlans);
export const POST = adminRoute(async (ctx, req) => created(await createPlan(ctx, await readBody(req, planSchema))));
