import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, Badge, Empty, PageHeader, Section } from "@/components/ui";
import { ConfirmButton } from "@/components/dialog";
import { date } from "@/lib/format";
import { ROLE_LABELS, can } from "@/lib/permissions";
import { memberFilterSchema } from "@/lib/schemas";
import { listInvitations, listMembers } from "@/server/services/team";
import { seatsUsed } from "@/server/services/subscriptions";
import { orgPage } from "@/server/session";
import { EditMember, InviteMember } from "./team-forms";

export default async function Team({ searchParams }: PageProps<"/team">) {
  const ctx = await orgPage("team:read");
  const { q, status } = memberFilterSchema.parse(await searchParams);
  const [everyone, invitations, seats] = await Promise.all([
    listMembers(ctx.organizationId),
    listInvitations(ctx.organizationId),
    seatsUsed(ctx.organizationId),
  ]);
  const members = everyone.filter(
    (m) =>
      (!status || m.status === status) &&
      (!q || `${m.user.name} ${m.user.email}`.toLowerCase().includes(q.toLowerCase())),
  );
  const canManage = can(ctx.role, "team:manage");
  const canInvite = ctx.subscription && can(ctx.role, "team:invite");
  const max = ctx.subscription?.plan.maxMembers;

  return (
    <>
      <PageHeader
        title="Team"
        description={max ? `${seats} of ${max} seats used` : undefined}
        action={canInvite && <InviteMember />}
      />
      <form className="card mb-5 flex flex-wrap items-end gap-3 p-3 sm:p-4">
        <label className="min-w-0 flex-1 basis-48 font-medium">
          Search
          <input
            className="input mt-1.5 font-normal"
            type="search"
            name="q"
            placeholder="Name or email"
            defaultValue={q}
          />
        </label>
        <label className="font-medium">
          Status
          <select className="input mt-1.5 font-normal" name="status" defaultValue={status ?? ""}>
            <option value="">Any</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <button className="btn btn-secondary">Apply</button>
      </form>
      <Section title="Members">
        {members.length === 0 && (
          <Empty>
            No members match.{" "}
            <Link className="btn btn-secondary" href="/team">
              Show everyone
            </Link>
          </Empty>
        )}
        {everyone.length === 1 && members.length === 1 && canInvite && invitations.length === 0 && (
          <Empty>
            It's only you so far. Invite someone to share the work.
            <InviteMember />
          </Empty>
        )}
        <ul>
          {members.map((m) => (
            <Person
              key={m.id}
              name={m.user.name}
              email={m.user.email}
              role={ROLE_LABELS[m.role]}
              status={m.status}
              when={`Joined ${date(m.createdAt)}`}
            >
              {canManage && (
                <>
                  <EditMember id={m.id} name={m.user.name} role={m.role} />
                  {m.userId !== ctx.userId && (
                    <>
                      {m.status === "ACTIVE" ? (
                        <ConfirmButton
                          label="Deactivate"
                          className="btn-link"
                          method="PATCH"
                          path={`/api/team/${m.id}`}
                          body={{ status: "INACTIVE" }}
                          title={`Deactivate ${m.user.name}`}
                          success={`${m.user.name} was deactivated`}
                          message="They will be signed out now and can't sign in until you activate them again. This frees their seat."
                        />
                      ) : (
                        <ConfirmButton
                          label="Activate"
                          className="btn-link"
                          danger={false}
                          method="PATCH"
                          path={`/api/team/${m.id}`}
                          body={{ status: "ACTIVE" }}
                          title={`Activate ${m.user.name}`}
                          success={`${m.user.name} was activated`}
                          message="They will be able to sign in again. This uses one seat."
                        />
                      )}
                      <ConfirmButton
                        label="Remove"
                        method="DELETE"
                        path={`/api/team/${m.id}`}
                        title={`Remove ${m.user.name}`}
                        success={`${m.user.name} was removed`}
                        message="They lose access to this organization now, and their tasks become unassigned."
                      />
                    </>
                  )}
                </>
              )}
            </Person>
          ))}
        </ul>
      </Section>

      {invitations.length > 0 && (
        <Section title="Invitations">
          <ul>
            {invitations.map((i) => (
              <Person
                key={i.id}
                name={i.name}
                email={i.email}
                role={ROLE_LABELS[i.role]}
                status={i.expiresAt > new Date() ? "INVITED" : "EXPIRED"}
                when={`Invite ${i.expiresAt > new Date() ? "expires" : "expired"} ${date(i.expiresAt)}`}
              >
                {canManage && (
                  <ConfirmButton
                    label="Revoke"
                    method="DELETE"
                    path={`/api/team/invitations/${i.id}`}
                    title={`Revoke ${i.name}'s invitation`}
                    success="Invitation revoked"
                    message="Their invite link stops working and the seat is freed."
                  />
                )}
              </Person>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function Person({
  name,
  email,
  role,
  status,
  when,
  children,
}: {
  name: string;
  email: string;
  role: string;
  status: string;
  when: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-5 py-3">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <Avatar name={name} />
        <p className="min-w-0">
          <span className="font-medium">{name}</span>
          <span className="block truncate text-[13px] text-ink-3">{email}</span>
        </p>
      </div>
      <p className="w-44">
        {role}
        <span className="block text-[13px] text-ink-3">{when}</span>
      </p>
      <p className="w-20">{status !== "ACTIVE" && <Badge status={status} />}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 sm:w-52 sm:justify-end">{children}</div>
    </li>
  );
}
