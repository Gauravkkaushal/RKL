import { orgRoute, pageOf } from "@/server/http";
import { listPayments } from "@/server/services/payments";

export const GET = orgRoute("billing:read", async (ctx, req) => pageOf(req, await listPayments(ctx.organizationId)));
