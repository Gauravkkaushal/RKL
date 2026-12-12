import { orgRoute } from "@/server/http";
import { listInvitations, listMembers } from "@/server/services/team";

export const GET = orgRoute("team:read", async ({ organizationId }) => {
  const [members, invitations] = await Promise.all([listMembers(organizationId), listInvitations(organizationId)]);
  return { members, invitations };
});
