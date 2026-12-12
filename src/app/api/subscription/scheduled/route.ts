import { orgRoute } from "@/server/http";
import { cancelScheduledChange } from "@/server/services/subscriptions";

export const DELETE = orgRoute("billing:manage", cancelScheduledChange);
