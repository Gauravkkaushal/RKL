import { orgRoute, pageOf } from "@/server/http";
import { activityLog } from "@/server/services/organization";

export const GET = orgRoute("activity:read", async (ctx, req) => pageOf(req, await activityLog(ctx)));
