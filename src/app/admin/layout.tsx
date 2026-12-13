import type { ReactNode } from "react";
import { Shell, type NavItem } from "@/components/shell";
import { adminPage } from "@/server/session";

const NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "dashboard", heading: "Platform" },
  { href: "/admin/organizations", label: "Organizations", icon: "organizations" },
  { href: "/admin/users", label: "Users", icon: "team" },
  { href: "/admin/plans", label: "Plans", icon: "plans" },
  { href: "/admin/billing", label: "Billing", icon: "billing" },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { userEmail } = await adminPage();
  return (
    <Shell dark title="Tenantly" subtitle="Platform console" user="Master Admin" userRole={userEmail} items={NAV}>
      {children}
    </Shell>
  );
}
