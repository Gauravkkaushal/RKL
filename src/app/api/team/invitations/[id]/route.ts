import { orgRoute } from "@/server/http";
import { revokeInvitation } from "@/server/services/team";

export const DELETE = orgRoute("team:manage", (ctx, _req, { id }) => revokeInvitation(ctx, id));
