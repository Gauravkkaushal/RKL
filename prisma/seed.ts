import "dotenv/config";
import type { Role } from "../src/generated/prisma/enums";
import { registerSchema } from "../src/lib/schemas";
import { hashPassword } from "../src/server/crypto";
import { db, lockUser } from "../src/server/db";
import { applyPlan } from "../src/server/services/subscriptions";

// Safe to run repeatedly: plans and users are upserted, and an organization is only created once.
// This script is the only way to create a Master Admin.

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
  const email = process.env.MASTER_ADMIN_EMAIL?.trim();
  const password = process.env.MASTER_ADMIN_PASSWORD;
  const master =
    email || password ? registerSchema.pick({ email: true, password: true }).safeParse({ email, password }) : null;
  if (master && !master.success)
    throw new Error("Set both MASTER_ADMIN_EMAIL and a valid MASTER_ADMIN_PASSWORD to seed a Master Admin.");
  const demo =
    process.env.SEED_DEMO_DATA === "true" ? registerSchema.shape.password.safeParse(process.env.SEED_PASSWORD) : null;
  if (demo && !demo.success) throw new Error("Set a valid SEED_PASSWORD when SEED_DEMO_DATA is true.");
  if (master && demo && organizations.some(({ people }) => people.some(([, , email]) => email === master.data.email)))
    throw new Error("Use a different email for the Master Admin and the demo accounts.");

  for (const plan of plans) await db.plan.upsert({ where: { name: plan.name }, update: {}, create: plan });
  if (master) {
    const { email, password } = master.data;
    const admin = await db.user.upsert({
      where: { email },
      update: {},
      create: { email, name: "Master Admin", passwordHash: await hashPassword(password), isPlatformAdmin: true },
    });
    if (!admin.isPlatformAdmin) throw new Error("MASTER_ADMIN_EMAIL belongs to an existing non-admin account.");
  }

  if (demo) await seedDemo(demo.data);
  console.log("Seeding complete.");
}

async function seedDemo(password: string) {
  const passwordHash = await hashPassword(password);
  for (const { name, industry, plan: planName, people, tasks } of organizations) {
    if (await db.organization.findFirst({ where: { name } })) continue;
    const plan = await db.plan.findUniqueOrThrow({ where: { name: planName } });
    await db.$transaction(async (tx) => {
      const members: { role: Role; user: { id: string; name: string } }[] = [];
      for (const [role, personName, email] of people) {
        const user = await tx.user.upsert({
          where: { email },
          update: {},
          create: { email, name: personName, passwordHash },
        });
        await lockUser(tx, user.id);
        if (user.isPlatformAdmin || (await tx.membership.count({ where: { userId: user.id } })))
          throw new Error(`Demo email ${email} belongs to an account already in use.`);
        members.push({ role, user });
      }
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
}

main().finally(() => db.$disconnect());
