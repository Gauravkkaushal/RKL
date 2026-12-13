import { after } from "next/server";
import { db } from "./db";
import { AppError } from "./errors";

let nextPruneAt = 0;

export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const [row] = await db.$queryRaw<{ count: number; retryAfter: number }[]>`
    INSERT INTO "RateLimit" AS r (key, count, "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN r."resetAt" < now() THEN 1 ELSE r.count + 1 END,
      "resetAt" = CASE WHEN r."resetAt" < now() THEN excluded."resetAt" ELSE r."resetAt" END
    RETURNING count, ceil(extract(epoch FROM "resetAt" - now()))::int AS "retryAfter"`;
  if (row && row.count > max)
    throw new AppError(429, "RATE_LIMITED", "Too many attempts. Wait a little and try again.", {
      "Retry-After": String(row.retryAfter),
    });

  const now = Date.now();
  if (now >= nextPruneAt) {
    nextPruneAt = now + 60_000;
    after(async () => {
      await db.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" <= now()`;
    });
  }
}
