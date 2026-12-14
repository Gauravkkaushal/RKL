import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { permissionFailure, type Permission } from "@/lib/permissions";
import { newToken, sha256 } from "./crypto";
import { db, type Tx } from "./db";
import { AppError, forbidden } from "./errors";
import { currentSubscription } from "./services/subscriptions";

export const SESSION_COOKIE = "session";
const SESSION_DAYS = 7;

export const sessionCookie = {
  httpOnly: true,
  sameSite: "lax",
  // Startup allows plain HTTP in production only for loopback checks.
  secure: process.env.NODE_ENV === "production" && URL.parse(process.env.APP_URL ?? "")?.protocol !== "http:",
  path: "/",
  maxAge: SESSION_DAYS * 86_400,
} as const;

export async function createSession(tx: Tx, userId: string) {
  const { token, tokenHash } = newToken();
  await tx.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  await tx.session.create({
    data: { tokenHash, userId, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) },
  });
  return token;
}

async function findUser(token: string | undefined) {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        include: {
          memberships: {
            where: { status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
            take: 1,
            include: { organization: true },
          },
        },
      },
    },
  });
  if (!session || session.expiresAt < new Date() || session.user.status !== "ACTIVE") return null;
  return session.user;
}

async function requireUser(token: string | undefined) {
  const user = await findUser(token);
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Please sign in.");
  return user;
}

/**
 * The trusted tenant context. organizationId and role come from the database row behind the session
 * cookie on every request; nothing in the URL, body or headers can influence them.
 */
const organizationContext = cache(async (token: string | undefined) => {
  const user = await requireUser(token);
  const membership = user.memberships[0];
  if (user.isPlatformAdmin || !membership) throw forbidden("This area is for organization members.", "NOT_A_MEMBER");
  const { organization, role } = membership;
  if (organization.status === "SUSPENDED")
    throw forbidden("Your organization is suspended. Contact support.", "SUSPENDED");

  const subscription = await currentSubscription(organization.id);
  return {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    organizationId: organization.id,
    organization,
    role,
    subscription,
  };
});

export async function orgContext(token: string | undefined, permission: Permission) {
  const ctx = await organizationContext(token);
  const failure = permissionFailure(ctx.role, permission, ctx.subscription);
  if (failure === "FORBIDDEN") throw forbidden();
  if (failure === "SUBSCRIPTION_INACTIVE")
    throw new AppError(402, "SUBSCRIPTION_INACTIVE", "Your subscription has expired. Choose a plan to continue.");
  if (failure === "FEATURE_NOT_IN_PLAN")
    throw forbidden("Your current plan doesn't include this feature.", "FEATURE_NOT_IN_PLAN");
  return ctx;
}
export type OrgContext = Awaited<ReturnType<typeof orgContext>>;

export async function adminContext(token: string | undefined) {
  const user = await requireUser(token);
  if (!user.isPlatformAdmin) throw forbidden();
  return { userId: user.id, userName: user.name, userEmail: user.email };
}
export type AdminContext = Awaited<ReturnType<typeof adminContext>>;

// Page guards. Every page calls one, because layouts don't re-run on client navigation.

const cookieToken = async () => (await cookies()).get(SESSION_COOKIE)?.value;

function redirectFor(err: unknown): never {
  if (!(err instanceof AppError)) throw err;
  if (err.status === 401) redirect("/login");
  if (err.code === "SUSPENDED") redirect("/suspended");
  redirect(`/forbidden?code=${err.code}`);
}

export const orgPage = cache(async (permission: Permission) =>
  orgContext(await cookieToken(), permission).catch(redirectFor),
);
export const adminPage = cache(async () => adminContext(await cookieToken()).catch(redirectFor));

/** Where a signed-in visitor belongs, or null when signed out. */
export async function homePath() {
  const user = await findUser(await cookieToken());
  return user && (user.isPlatformAdmin ? "/admin" : "/dashboard");
}
