import { loginSchema } from "@/lib/schemas";
import { clientIp, publicRoute, readBody, signedIn } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { login } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  const body = await readBody(req, loginSchema);
  const ip = clientIp(req);
  // The address is part of the key, so an attacker elsewhere can't lock the real owner out.
  await rateLimit(`login:${ip}:${body.email}`, 5, 60);
  await rateLimit(`login:${ip}`, 50, 900);
  const { token, redirectTo } = await login(body);
  return signedIn(token, redirectTo);
});
