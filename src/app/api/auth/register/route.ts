import { registerSchema } from "@/lib/schemas";
import { clientIp, publicRoute, readBody, signedIn } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { register } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  await rateLimit(`register:${clientIp(req)}`, 3, 60);
  return signedIn(await register(await readBody(req, registerSchema)), "/dashboard", 201);
});
