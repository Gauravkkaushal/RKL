import { orgUpdateSchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { dashboard, updateOrganization } from "@/server/services/organization";

export const GET = orgRoute("org:read", dashboard);
export const PATCH = orgRoute("org:update", async (ctx, req) =>
  updateOrganization(ctx, await readBody(req, orgUpdateSchema)),
);
