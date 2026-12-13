import { NextResponse } from "next/server";
import { freePlanSchema, pageSchema, pageWindow } from "@/lib/schemas";
import { created, orgRoute, query, readBody } from "@/server/http";
import { selectFreePlan, subscriptionHistory } from "@/server/services/subscriptions";

export const GET = orgRoute("billing:read", async (ctx, req) => {
  const paging = pageSchema.parse(query(req));
  const { items, total } = await subscriptionHistory(ctx.organizationId, pageWindow(paging));
  return NextResponse.json({ data: { current: ctx.subscription, history: items }, meta: { ...paging, total } });
});
/** Free plans only. A paid plan is activated solely by a verified payment. */
export const POST = orgRoute("billing:manage", async (ctx, req) =>
  created(await selectFreePlan(ctx, (await readBody(req, freePlanSchema)).planId)),
);
