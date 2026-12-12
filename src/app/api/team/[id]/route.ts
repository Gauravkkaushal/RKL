import { memberUpdateSchema } from "@/lib/schemas";
import { orgRoute, readBody } from "@/server/http";
import { removeMember, updateMember } from "@/server/services/team";

export const PATCH = orgRoute("team:manage", async (ctx, req, { id }) =>
  updateMember(ctx, id, await readBody(req, memberUpdateSchema)),
);
export const DELETE = orgRoute("team:manage", (ctx, _req, { id }) => removeMember(ctx, id));
