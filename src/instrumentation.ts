/** Runs once at startup, so a missing setting fails loudly instead of on the first request that needs it. */
export function register() {
  const missing = ["DATABASE_URL", "APP_URL"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}. See .env.example.`);
}
