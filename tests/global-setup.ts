import { execSync } from "node:child_process";

/** Rebuilds the dedicated test database from the real migrations. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:55432/tenantly_test";
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("Refusing to reset a database not named *_test");
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url },
    stdio: "pipe",
  });
}
