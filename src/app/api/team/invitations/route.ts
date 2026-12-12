import { inviteSchema } from "@/lib/schemas";
import { created, orgRoute, readBody } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { inviteMember } from "@/server/services/team";

export const POST = orgRoute("team:invite", async (ctx, req) => {
  await rateLimit(`invite:${ctx.organizationId}`, 30, 3600);
  return created(await inviteMember(ctx, await readBody(req, inviteSchema)));
});
