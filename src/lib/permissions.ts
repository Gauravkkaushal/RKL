import type { Role } from "@/generated/prisma/enums";

/** Every plan feature that exists. The server enforces each one; see RULES below. */
export const FEATURES = {
  TASKS: "Task management",
  ACTIVITY_LOG: "Full activity log",
  DATA_EXPORT: "Activity log CSV export",
} as const;
export type Feature = keyof typeof FEATURES;

export const ROLE_LABELS: Record<Role, string> = {
  ORG_ADMIN: "Organization Admin",
  MANAGER: "Manager",
  MEMBER: "Team Member",
};

export type Rule = { roles: Role[]; feature?: Feature; needsSubscription?: boolean };

const ADMIN: Role[] = ["ORG_ADMIN"];
const ADMIN_AND_MANAGER: Role[] = ["ORG_ADMIN", "MANAGER"];
const EVERYONE: Role[] = ["ORG_ADMIN", "MANAGER", "MEMBER"];

/** Who can do what, and which plan feature it needs. The single source of truth for tenant access. */
export const RULES = {
  "org:read": { roles: EVERYONE },
  "org:update": { roles: ADMIN },
  "team:read": { roles: ADMIN_AND_MANAGER },
  "team:invite": { roles: ADMIN, needsSubscription: true },
  "team:manage": { roles: ADMIN },
  "task:read": { roles: EVERYONE, feature: "TASKS" },
  "task:update": { roles: EVERYONE, feature: "TASKS", needsSubscription: true },
  "task:manage": { roles: ADMIN_AND_MANAGER, feature: "TASKS", needsSubscription: true },
  "activity:read": { roles: ADMIN_AND_MANAGER, feature: "ACTIVITY_LOG", needsSubscription: true },
  "activity:export": { roles: ADMIN_AND_MANAGER, feature: "DATA_EXPORT", needsSubscription: true },
  "plan:read": { roles: EVERYONE },
  "billing:read": { roles: EVERYONE },
  "billing:manage": { roles: ADMIN },
} satisfies Record<string, Rule>;
export type Permission = keyof typeof RULES;

export const can = (role: Role, permission: Permission) => RULES[permission].roles.includes(role);
