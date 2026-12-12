import { resetPasswordSchema } from "@/lib/schemas";
import { clientIp, publicRoute, readBody } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { resetPassword } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  await rateLimit(`reset:${clientIp(req)}`, 20, 3600);
  await resetPassword(await readBody(req, resetPasswordSchema));
  return { redirectTo: "/login?reset=1" };
});
