import { orgRoute } from "@/server/http";
import { activePlans } from "@/server/services/subscriptions";

export const GET = orgRoute("plan:read", activePlans);
