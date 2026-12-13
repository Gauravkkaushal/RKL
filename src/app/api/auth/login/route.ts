import { loginSchema } from "@/lib/schemas";
import { sha256 } from "@/server/crypto";
import { clientIp, publicRoute, readBody, signedIn } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { login } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  const body = await readBody(req, loginSchema);
  const ip = clientIp(req);
  // Apply the IP limit before allocating any account buckets.
  await rateLimit(`login:ip:${ip}`, 50, 900);
  const account = sha256(body.email);
  await rateLimit(`login:ip:${ip}:${account}`, 5, 60);
  await rateLimit(`login:account:${account}`, 15, 60);
  const { token, redirectTo } = await login(body);
  return signedIn(token, redirectTo);
});
