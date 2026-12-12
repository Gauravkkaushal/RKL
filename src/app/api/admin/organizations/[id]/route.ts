import { orgStatusSchema } from "@/lib/schemas";
import { adminRoute, readBody } from "@/server/http";
import { organizationDetail, setOrganizationStatus } from "@/server/services/admin";

export const GET = adminRoute((_ctx, _req, { id }) => organizationDetail(id));
export const PATCH = adminRoute(async (ctx, req, { id }) =>
  setOrganizationStatus(ctx, id, (await readBody(req, orgStatusSchema)).status),
);
