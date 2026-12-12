import { userStatusSchema } from "@/lib/schemas";
import { adminRoute, readBody } from "@/server/http";
import { setUserStatus } from "@/server/services/admin";

export const PATCH = adminRoute(async (ctx, req, { id }) =>
  setUserStatus(ctx, id, (await readBody(req, userStatusSchema)).status),
);
