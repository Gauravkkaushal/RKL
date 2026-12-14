import { NextRequest } from "next/server";
import { afterEach, expect, test, vi } from "vitest";
import { register } from "@/instrumentation";
import { sha256 } from "@/server/crypto";
import { db } from "@/server/db";
import { clientIp } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { background, call, PASSWORD } from "./helpers";

afterEach(() => vi.unstubAllEnvs());

test("rate limiting clears expired rows and leaves current windows intact", async () => {
  await db.$executeRaw`
    INSERT INTO "RateLimit" (key, count, "resetAt")
    VALUES ('expired', 1, now() - interval '1 minute'), ('current', 1, now() + interval '1 minute')`;
  await rateLimit("ordinary-request", 3, 60);
  while (background.length) await background.shift();
  expect(await db.rateLimit.count({ where: { key: "expired" } })).toBe(0);
  expect(await db.rateLimit.count({ where: { key: { in: ["current", "ordinary-request"] } } })).toBe(2);
});

test("login honors the account-wide throttle for a request arriving on a trusted ingress", async () => {
  vi.stubEnv("VERCEL", "1");
  const email = "member@workspace.test";
  await db.$executeRaw`
    INSERT INTO "RateLimit" (key, count, "resetAt")
    VALUES (${`login:account:${sha256(email)}`}, 15, now() + interval '1 minute')`;
  const reply = await call("POST", "/api/auth/login", {
    body: { email, password: PASSWORD },
    headers: { "x-vercel-forwarded-for": "192.0.2.1" },
  });
  expect(reply.status).toBe(429);
  expect(reply.headers.get("retry-after")).toBeTruthy();
});

test("the JSON body size limit applies before input validation", async () => {
  const reply = await call("POST", "/api/auth/login", {
    body: { email: "member@workspace.test", password: "a".repeat(65 * 1024) },
  });
  expect(reply.status).toBe(413);
  expect(reply.body.error.code).toBe("PAYLOAD_TOO_LARGE");
});

test("client address selection requires a configured ingress and a single valid IP", () => {
  vi.stubEnv("VERCEL", "0");
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "");
  const req = new NextRequest("https://workspace.test", { headers: { "x-forwarded-for": "192.0.2.1" } });
  expect(clientIp(req)).toBe("unknown");
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-forwarded-for");
  expect(clientIp(req)).toBe("192.0.2.1");
  req.headers.set("x-forwarded-for", "192.0.2.1, 192.0.2.2");
  expect(clientIp(req)).toBe("unknown");
});

test("public production URL requires HTTPS while local production checks can use HTTP", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "http://workspace.test");
  expect(register).toThrow(/must use HTTPS/);
  vi.stubEnv("APP_URL", "https://workspace.test");
  expect(register).not.toThrow();
  vi.stubEnv("APP_URL", "http://127.0.0.1:3000");
  expect(register).not.toThrow();
});
