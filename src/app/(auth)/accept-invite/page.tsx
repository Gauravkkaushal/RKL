import { ROLE_LABELS } from "@/lib/permissions";
import { findInvitation } from "@/server/services/auth";
import { AcceptInviteForm } from "../forms";

export default async function AcceptInvite({ searchParams }: PageProps<"/accept-invite">) {
  const token = String((await searchParams).token ?? "");
  const found = await findInvitation(token);
  if (!found)
    return (
      <>
        <h1 className="mb-2 text-[28px] leading-9">This invitation doesn't work</h1>
        <p className="text-ink-2">It may have expired or been used already. Ask for a new one.</p>
      </>
    );
  const { invite, account } = found;
  return (
    <>
      <h1 className="mb-2 text-[28px] leading-9">Join {invite.organization.name}</h1>
      <p className="mb-6 text-ink-2">
        {invite.email} will join as {ROLE_LABELS[invite.role]}.
      </p>
      <AcceptInviteForm token={token} hasAccount={!!account} />
    </>
  );
}
