/** Runs once at startup, so a missing setting fails loudly instead of on the first request that needs it. */
export function register() {
  const missing = ["DATABASE_URL", "APP_URL"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}. See .env.example.`);

  const url = URL.parse(process.env.APP_URL ?? "");
  if (!url || !["http:", "https:"].includes(url.protocol)) throw new Error("APP_URL must be an HTTP or HTTPS URL.");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (process.env.NODE_ENV === "production" && url.protocol === "http:" && !loopback)
    throw new Error("APP_URL must use HTTPS in production, except for loopback addresses.");

  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  if (header && !/^[a-z][a-z0-9-]*$/i.test(header))
    throw new Error("TRUSTED_CLIENT_IP_HEADER must be an HTTP header name.");
}
