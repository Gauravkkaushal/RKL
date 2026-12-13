import type { ReactNode } from "react";
import { Shell, type NavItem } from "@/components/shell";
import { ROLE_LABELS, permissionFailure, type Permission } from "@/lib/permissions";
import { orgPage } from "@/server/session";

const NAV: (NavItem & { needs: Permission })[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", heading: "Workspace", needs: "org:read" },
  { href: "/tasks", label: "Tasks", icon: "tasks", needs: "task:read" },
  { href: "/team", label: "Team", icon: "team", needs: "team:read" },
  { href: "/activity", label: "Activity", icon: "activity", needs: "activity:read" },
  { href: "/plans", label: "Plans", icon: "plans", heading: "Account", needs: "plan:read" },
  { href: "/billing", label: "Billing", icon: "billing", needs: "billing:read" },
  { href: "/settings", label: "Settings", icon: "settings", needs: "org:update" },
];

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const ctx = await orgPage("org:read");
  return (
    <Shell
      title={ctx.organization.name}
      subtitle={ctx.subscription ? `${ctx.subscription.plan.name} plan` : "No active plan"}
      user={ctx.userName}
      userRole={ROLE_LABELS[ctx.role]}
      items={NAV.filter((item) => !permissionFailure(ctx.role, item.needs, ctx.subscription))}
    >
      {!ctx.subscription && (
        <p role="alert" className="mb-6 rounded-lg bg-warn-soft px-4 py-3 text-warn">
          Your subscription has expired, so the workspace is read-only until an organization admin chooses a plan.
        </p>
      )}
      {children}
    </Shell>
  );
}
