import { freePlanSchema } from "@/lib/schemas";
import { created, orgRoute, readBody } from "@/server/http";
import { selectFreePlan, subscriptionHistory } from "@/server/services/subscriptions";

export const GET = orgRoute("billing:read", async (ctx) => ({
  current: ctx.subscription,
  history: await subscriptionHistory(ctx.organizationId),
}));
/** Free plans only. A paid plan is activated solely by a verified payment. */
export const POST = orgRoute("billing:manage", async (ctx, req) =>
  created(await selectFreePlan(ctx, (await readBody(req, freePlanSchema)).planId)),
);
