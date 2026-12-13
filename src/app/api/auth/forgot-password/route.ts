import { after } from "next/server";
import { forgotPasswordSchema } from "@/lib/schemas";
import { AppError } from "@/server/errors";
import { clientIp, publicRoute, readBody } from "@/server/http";
import { mailConfigured } from "@/server/mail";
import { rateLimit } from "@/server/rate-limit";
import { forgotPassword } from "@/server/services/auth";

export const POST = publicRoute(async (req) => {
  const { email } = await readBody(req, forgotPasswordSchema);
  if (!mailConfigured())
    throw new AppError(503, "EMAIL_UNAVAILABLE", "Password reset is temporarily unavailable. Contact support.");
  await rateLimit(`forgot:${clientIp(req)}`, 10, 3600);
  await rateLimit(`forgot:${email}`, 3, 3600);
  // Runs after the reply, so the reply takes equally long whether or not the account exists.
  after(() => forgotPassword(email));
  return { message: "If an account exists for that email, a reset link is on its way." };
});
