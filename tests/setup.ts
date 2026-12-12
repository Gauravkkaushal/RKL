import { beforeEach, vi } from "vitest";
import { db } from "@/server/db";
import { background, fakeRazorpay, outbox } from "./helpers";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => unknown) => void background.push(fn()),
}));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (mail: (typeof outbox)[number]) => void outbox.push(mail),
    }),
  },
}));

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE "Organization", "User", "Plan", "WebhookEvent", "RateLimit" CASCADE`;
  await db.plan.createMany({
    data: [
      {
        id: "free",
        name: "Free",
        description: "Free",
        tier: 0,
        monthlyPrice: 0,
        yearlyPrice: 0,
        maxMembers: 3,
        features: ["TASKS"],
      },
      {
        id: "pro",
        name: "Pro",
        description: "Pro",
        tier: 1,
        monthlyPrice: 99900,
        yearlyPrice: 999900,
        maxMembers: 10,
        features: ["TASKS", "ACTIVITY_LOG"],
      },
      {
        id: "business",
        name: "Business",
        description: "Business",
        tier: 2,
        monthlyPrice: 249900,
        yearlyPrice: 2499900,
        maxMembers: 50,
        features: ["TASKS", "ACTIVITY_LOG", "DATA_EXPORT"],
      },
    ],
  });
  outbox.length = 0;
  fakeRazorpay.reset();
});
