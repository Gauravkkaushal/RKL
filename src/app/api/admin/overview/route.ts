import { adminRoute } from "@/server/http";
import { platformOverview } from "@/server/services/admin";

export const GET = adminRoute(platformOverview);
