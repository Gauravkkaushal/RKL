import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Only a build-time marker for Next.js; it throws when imported anywhere else.
      "server-only": fileURLToPath(new URL("./tests/empty.ts", import.meta.url)),
    },
  },
  test: {
    globalSetup: "./tests/global-setup.ts",
    setupFiles: "./tests/setup.ts",
    fileParallelism: false, // all test files share one database
    testTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:55432/tenantly_test",
      APP_URL: "http://localhost:3000",
      SMTP_URL: "smtp://test",
      RAZORPAY_KEY_ID: "rzp_test_dummy",
      RAZORPAY_KEY_SECRET: "test-key-secret",
      RAZORPAY_WEBHOOK_SECRET: "test-webhook-secret",
    },
  },
});
