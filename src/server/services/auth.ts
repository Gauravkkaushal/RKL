import "server-only";
import type { z } from "zod";
import type { acceptInviteSchema, loginSchema, registerSchema, resetPasswordSchema } from "@/lib/schemas";
import { audit } from "../audit";
import { hashPassword, needsRehash, newToken, sha256, verifyPassword } from "../crypto";
import { db, lockOrg, lockUser } from "../db";
import { AppError, conflict, forbidden } from "../errors";
import { appUrl, sendMail } from "../mail";
import { createSession } from "../session";
import { assertSeatAvailable, startOnFreePlan } from "./subscriptions";

const RESET_MINUTES = 15;
const invalidCredentials = () => new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
const invalidReset = () => new AppError(400, "INVALID_TOKEN", "This reset link is invalid or has expired.");
const invalidInvite = () => new AppError(400, "INVALID_TOKEN", "This invitation is invalid or has expired.");

/** Creates the organization and its first admin. Returns the new session token. */
export async function register(input: z.output<typeof registerSchema>) {
  const { email, name, password, organizationName, ...details } = input;
  if (await db.user.findUnique({ where: { email } })) throw conflict("An account with this email already exists.");
  const passwordHash = await hashPassword(password);

  // All or nothing: an organization never exists without its admin, or the reverse.
  return db.$transaction(async (tx) => {
    const organization = await tx.organization.create({ data: { name: organizationName, ...details } });
    const user = await tx.user.create({ data: { email, name, passwordHash } });
    await tx.membership.create({ data: { organizationId: organization.id, userId: user.id, role: "ORG_ADMIN" } });
    await startOnFreePlan(tx, organization.id);
    await audit(tx, {
      organizationId: organization.id,
      actorId: user.id,
      action: "organization.registered",
      message: `${name} registered ${organizationName}`,
    });
    return createSession(tx, user.id);
  });
}

/** Checks the password. @throws 401 with the same message for a wrong password and an unknown email. */
export async function login({ email, password }: z.output<typeof loginSchema>) {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true },
  });
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) throw invalidCredentials();
  const rehash = needsRehash(user.passwordHash) ? await hashPassword(password) : null;

  return db.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    const current = await tx.user.findUnique({
      where: { id: user.id },
      select: {
        status: true,
        isPlatformAdmin: true,
        passwordHash: true,
        memberships: { where: { status: "ACTIVE" }, take: 1, select: { id: true } },
      },
    });
    if (
      !current ||
      (current.passwordHash !== user.passwordHash && !(await verifyPassword(password, current.passwordHash)))
    )
      throw invalidCredentials();
    if (current.status !== "ACTIVE" || (!current.isPlatformAdmin && !current.memberships.length))
      throw forbidden("Your account is not active. Contact your organization's admin.", "ACCOUNT_INACTIVE");
    if (rehash && current.passwordHash === user.passwordHash)
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: rehash } });
    return { token: await createSession(tx, user.id), redirectTo: current.isPlatformAdmin ? "/admin" : "/dashboard" };
  });
}

/** Ends the session on the server. */
export const logout = (token: string) => db.session.deleteMany({ where: { tokenHash: sha256(token) } });

/** Emails a single-use link and cancels earlier ones. Says nothing about whether the email exists. */
export async function forgotPassword(email: string) {
  const user = await db.user.findUnique({ where: { email, status: "ACTIVE" }, select: { id: true } });
  if (!user) return;
  const { token, tokenHash } = newToken();
  const issued = await db.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    if (!(await tx.user.count({ where: { id: user.id, status: "ACTIVE" } }))) return false;
    await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await tx.passwordResetToken.create({
      data: { tokenHash, userId: user.id, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) },
    });
    return true;
  });
  if (!issued) return;
  sendMail(
    email,
    "Reset your password",
    `Open this link within ${RESET_MINUTES} minutes to set a new password:\n\n${appUrl(`/reset-password?token=${token}`)}`,
  );
}

/** Sets a new password and signs the user out everywhere. @throws 400 when the link is used or expired. */
export async function resetPassword({ token, password }: z.output<typeof resetPasswordSchema>) {
  const tokenHash = sha256(token);
  const validToken = () => ({ tokenHash, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" as const } });
  const row = await db.passwordResetToken.findUnique({ where: validToken(), select: { userId: true } });
  if (!row) throw invalidReset();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await lockUser(tx, row.userId);
    const valid = await tx.passwordResetToken.findUnique({
      where: validToken(),
      select: { userId: true },
    });
    if (!valid) throw invalidReset();
    await tx.passwordResetToken.deleteMany({ where: { userId: row.userId } });
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } });
  });
}

/** The invitation behind a link, or null when it is invalid or expired. */
export async function findInvitation(token: string) {
  const invite = await db.invitation.findUnique({
    where: { tokenHash: sha256(token), expiresAt: { gt: new Date() } },
    include: { organization: { select: { name: true, status: true } } },
  });
  if (!invite || invite.organization.status !== "ACTIVE") return null;
  const account = await db.user.findUnique({
    where: { email: invite.email },
    select: { id: true, passwordHash: true },
  });
  return { invite, account };
}

/** Turns an invitation into a membership. Returns the new session token. */
export async function acceptInvite({ token, password }: z.output<typeof acceptInviteSchema>) {
  const found = await findInvitation(token);
  if (!found) throw invalidInvite();
  const { invite, account } = found;
  // The inviter can see the link, so an existing account must still prove its own password.
  const currentPasswordRequired = () =>
    new AppError(401, "INVALID_CREDENTIALS", "You already have an account. Enter its current password.");
  if (account && !(await verifyPassword(password, account.passwordHash))) throw currentPasswordRequired();
  const passwordHash = account?.passwordHash ?? (await hashPassword(password));

  return db.$transaction(async (tx) => {
    const { organizationId, email, name, role } = invite;
    await lockOrg(tx, organizationId);
    if (!(await tx.organization.count({ where: { id: organizationId, status: "ACTIVE" } }))) throw invalidInvite();

    if (account) await lockUser(tx, account.id);
    const current = account && (await tx.user.findUnique({ where: { id: account.id }, omit: { passwordHash: false } }));
    if (
      account &&
      (!current ||
        (current.passwordHash !== account.passwordHash && !(await verifyPassword(password, current.passwordHash))))
    )
      throw currentPasswordRequired();
    if (current && current.status !== "ACTIVE") throw forbidden("Your account is disabled.", "ACCOUNT_INACTIVE");
    const { count } = await tx.invitation.deleteMany({ where: { id: invite.id, expiresAt: { gt: new Date() } } });
    if (!count) throw invalidInvite();
    const user = current ?? (await tx.user.create({ data: { email, name, passwordHash } }));
    if (user.isPlatformAdmin || (await tx.membership.count({ where: { userId: user.id } })))
      throw conflict("This account already belongs to an organization.");
    // Deleting the invitation freed its seat, so this only fails if the plan shrank meanwhile.
    await assertSeatAvailable(tx, organizationId);
    await tx.membership.create({ data: { organizationId, userId: user.id, role } });
    await audit(tx, {
      organizationId,
      actorId: user.id,
      action: "member.joined",
      message: `${user.name} joined the team`,
    });
    return createSession(tx, user.id);
  });
}
