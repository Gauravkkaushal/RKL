import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";

const create = () =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    // Hashes never leave the database unless a query opts in explicitly.
    omit: { user: { passwordHash: true }, invitation: { tokenHash: true } },
  });

// Reuse one client across hot reloads in development.
const cache = globalThis as { __db?: ReturnType<typeof create> };
export const db = (cache.__db ??= create());

export type Tx = Omit<typeof db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;
export type { Prisma };

/** Serializes writes that must be checked against an organization-wide rule (seat limit, plan change). */
export const lockOrg = (tx: Tx, organizationId: string) =>
  tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;

/** Acquire before changing credentials, membership access or sessions for an account. */
export const lockUser = (tx: Tx, userId: string) =>
  tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
