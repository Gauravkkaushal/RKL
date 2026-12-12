import { acceptInviteSchema } from "@/lib/schemas";
import { clientIp, publicRoute, readBody, signedIn } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { acceptInvite } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  await rateLimit(`accept:${clientIp(req)}`, 20, 3600);
  return signedIn(await acceptInvite(await readBody(req, acceptInviteSchema)), "/dashboard", 201);
});
