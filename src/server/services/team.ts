import "server-only";
import type { z } from "zod";
import { ROLE_LABELS } from "@/lib/permissions";
import type { inviteSchema, memberUpdateSchema } from "@/lib/schemas";
import { audit } from "../audit";
import { newToken } from "../crypto";
import { db, lockOrg, lockUser, type Tx } from "../db";
import { conflict, notFound } from "../errors";
import { appUrl, sendMail } from "../mail";
import type { OrgContext } from "../session";
import { assertSeatAvailable } from "./subscriptions";

const INVITE_DAYS = 7;

/** Everyone in the organization, active or not. */
export const listMembers = (organizationId: string) =>
  db.membership.findMany({
    where: { organizationId },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });

/** Invitations nobody has accepted yet, including expired ones. */
export const listInvitations = (organizationId: string) =>
  db.invitation.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" } });

/** Holds a seat and emails a single-use link. @throws 409 when the plan has no seat left. */
export async function inviteMember(ctx: OrgContext, input: z.output<typeof inviteSchema>) {
  const { organizationId } = ctx;
  const { token, tokenHash } = newToken();

  const invitation = await db.$transaction(async (tx) => {
    await lockOrg(tx, organizationId);
    const existing = await tx.user.findUnique({ where: { email: input.email }, include: { memberships: true } });
    if (existing && (existing.isPlatformAdmin || existing.memberships.length > 0))
      throw conflict("This email already belongs to an account.");
    await tx.invitation.deleteMany({ where: { organizationId, email: input.email, expiresAt: { lte: new Date() } } });
    if (await tx.invitation.count({ where: { organizationId, email: input.email } }))
      throw conflict("This person already has a pending invitation.");
    await assertSeatAvailable(tx, organizationId);
    await audit(tx, {
      organizationId,
      actorId: ctx.userId,
      action: "member.invited",
      message: `${ctx.userName} invited ${input.email} as ${ROLE_LABELS[input.role]}`,
    });
    return tx.invitation.create({
      data: { ...input, organizationId, tokenHash, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
    });
  });

  const inviteUrl = appUrl(`/accept-invite?token=${token}`);
  const orgName = ctx.organization.name;
  sendMail(input.email, `Join ${orgName}`, `${ctx.userName} invited you to join ${orgName}:\n\n${inviteUrl}`);
  return { invitation, inviteUrl };
}

/** Cancels an invitation and frees its seat. @throws 404 for another organization's invitation. */
export async function revokeInvitation(ctx: OrgContext, id: string) {
  const { organizationId } = ctx;
  await db.$transaction(async (tx) => {
    const where = { id, organizationId };
    const invitation = await tx.invitation.findFirst({ where });
    const { count } = await tx.invitation.deleteMany({ where });
    if (!invitation || !count) throw notFound("Invitation");
    await audit(tx, {
      organizationId,
      actorId: ctx.userId,
      action: "member.invite_revoked",
      message: `${ctx.userName} revoked the invitation for ${invitation.email}`,
    });
  });
}

/** Finds a member of the caller's own organization only; any other id is "not found". */
async function findOwnMember(tx: Tx, ctx: OrgContext, id: string) {
  await lockOrg(tx, ctx.organizationId);
  const member = await tx.membership.findFirst({
    where: { id, organizationId: ctx.organizationId },
    include: { user: { select: { name: true } } },
  });
  if (!member) throw notFound("Member");
  return member;
}

/** Guards against two admins removing each other at the same moment. */
async function assertAdminRemains(tx: Tx, organizationId: string) {
  const admins = await tx.membership.count({ where: { organizationId, role: "ORG_ADMIN", status: "ACTIVE" } });
  if (!admins) throw conflict("An organization needs at least one active admin.");
}

/** Changes a member's name, role or status. @throws 404 for another organization's member. */
export async function updateMember(ctx: OrgContext, id: string, input: z.output<typeof memberUpdateSchema>) {
  const { organizationId } = ctx;
  return db.$transaction(async (tx) => {
    const member = await findOwnMember(tx, ctx, id);
    const name = input.name === member.user.name ? undefined : input.name;
    const role = input.role === member.role ? undefined : input.role;
    const status = input.status === member.status ? undefined : input.status;
    if (member.userId === ctx.userId && (role || status)) throw conflict("You can't change your own role or status.");
    if (status) await lockUser(tx, member.userId);
    if (status === "ACTIVE") await assertSeatAvailable(tx, organizationId);

    if (name) await tx.user.update({ where: { id: member.userId }, data: { name } });
    const updated = await tx.membership.update({ where: { id }, data: { role, status } });
    await assertAdminRemains(tx, organizationId);
    if (status === "INACTIVE") await tx.session.deleteMany({ where: { userId: member.userId } });

    const changes = [
      name && `renamed to ${name}`,
      role && `made ${ROLE_LABELS[role]}`,
      status && (status === "ACTIVE" ? "activated" : "deactivated"),
    ].filter(Boolean);
    if (changes.length)
      await audit(tx, {
        organizationId,
        actorId: ctx.userId,
        action: "member.updated",
        message: `${member.user.name} was ${changes.join(" and ")} by ${ctx.userName}`,
      });
    return updated;
  });
}

/** Removes a member and signs them out. @throws 404 for another organization's member. */
export async function removeMember(ctx: OrgContext, id: string) {
  const { organizationId } = ctx;
  await db.$transaction(async (tx) => {
    const member = await findOwnMember(tx, ctx, id);
    if (member.userId === ctx.userId) throw conflict("You can't remove yourself.");
    await lockUser(tx, member.userId);
    await tx.task.updateMany({ where: { organizationId, assigneeId: member.userId }, data: { assigneeId: null } });
    await tx.membership.delete({ where: { id } });
    await assertAdminRemains(tx, organizationId);
    await tx.session.deleteMany({ where: { userId: member.userId } });
    await audit(tx, {
      organizationId,
      actorId: ctx.userId,
      action: "member.removed",
      message: `${ctx.userName} removed ${member.user.name}`,
    });
  });
}
