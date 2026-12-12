import "dotenv/config";
import type { Role } from "../src/generated/prisma/enums";
import { hashPassword } from "../src/server/crypto";
import { db } from "../src/server/db";
import { applyPlan } from "../src/server/services/subscriptions";

// Safe to run repeatedly: plans and users are upserted, and an organization is only created once.
// This script is the only way to create a Master Admin.

const password = process.env.SEED_PASSWORD || "Demo@12345";
const masterEmail = process.env.MASTER_ADMIN_EMAIL || "master@tenantly.example.com";
const masterPassword = process.env.MASTER_ADMIN_PASSWORD || password;

const plans = [
  {
    name: "Free",
    description: "For trying things out",
    tier: 0,
    monthlyPrice: 0,
    yearlyPrice: 0,
    maxMembers: 3,
    features: ["TASKS"],
  },
  {
    name: "Pro",
    description: "For growing teams",
    tier: 1,
    monthlyPrice: 99900,
    yearlyPrice: 999900,
    maxMembers: 10,
    features: ["TASKS", "ACTIVITY_LOG"],
  },
  {
    name: "Business",
    description: "For larger organizations",
    tier: 2,
    monthlyPrice: 249900,
    yearlyPrice: 2499900,
    maxMembers: 50,
    features: ["TASKS", "ACTIVITY_LOG", "DATA_EXPORT"],
  },
];

const organizations: {
  name: string;
  industry: string;
  plan: string;
  people: [Role, string, string][];
  tasks: string[];
}[] = [
  {
    name: "Acme Studio",
    industry: "Design",
    plan: "Pro",
    people: [
      ["ORG_ADMIN", "Asha Rao", "admin@acme.example.com"],
      ["MANAGER", "Kabir Mehta", "manager@acme.example.com"],
      ["MEMBER", "Neha Singh", "member@acme.example.com"],
    ],
    tasks: ["Prepare the Q1 brand refresh", "Review client feedback", "Update the portfolio page"],
  },
  {
    name: "Globex Logistics",
    industry: "Logistics",
    plan: "Free",
    people: [
      ["ORG_ADMIN", "Vikram Nair", "admin@globex.example.com"],
      ["MEMBER", "Sara Khan", "member@globex.example.com"],
    ],
    tasks: ["Audit warehouse inventory", "Renew the carrier contract"],
  },
];

async function main() {
  const passwordHash = await hashPassword(password);
  const upsertUser = (email: string, name: string) =>
    db.user.upsert({ where: { email }, update: {}, create: { email, name, passwordHash } });

  for (const plan of plans) await db.plan.upsert({ where: { name: plan.name }, update: {}, create: plan });
  await db.user.upsert({
    where: { email: masterEmail },
    update: {},
    create: {
      email: masterEmail,
      name: "Master Admin",
      passwordHash: await hashPassword(masterPassword),
      isPlatformAdmin: true,
    },
  });

  for (const { name, industry, plan: planName, people, tasks } of organizations) {
    if (await db.organization.findFirst({ where: { name } })) continue;
    const plan = await db.plan.findUniqueOrThrow({ where: { name: planName } });
    const members: { role: Role; user: { id: string; name: string } }[] = [];
    for (const [role, personName, email] of people) members.push({ role, user: await upsertUser(email, personName) });

    await db.$transaction(async (tx) => {
      const { id: organizationId } = await tx.organization.create({ data: { name, industry } });
      await tx.membership.createMany({
        data: members.map((m) => ({ organizationId, userId: m.user.id, role: m.role })),
      });
      // Demo data: the one place a paid plan starts without a payment.
      await applyPlan(tx, organizationId, plan, plan.monthlyPrice ? "MONTHLY" : null);
      await tx.task.createMany({
        data: tasks.map((title, i) => ({
          organizationId,
          title,
          assigneeId: members[(i + members.length - 1) % members.length]!.user.id,
        })),
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorId: members[0]!.user.id,
          action: "organization.registered",
          message: `${members[0]!.user.name} registered ${name}`,
        },
      });
    });
  }
  console.log("Seeded. See the README for the demo accounts.");
}

main().finally(() => db.$disconnect());
