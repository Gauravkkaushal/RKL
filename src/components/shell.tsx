"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { Icon, type IconName } from "./icons";
import { useToast } from "./toast";
import { Mark } from "./ui";

export type NavItem = { href: string; label: string; icon: IconName; heading?: string };

/** Page frame. The Master Admin console is dark so it can't be mistaken for a workspace. */
export function Shell({
  title,
  subtitle,
  user,
  userRole,
  items,
  dark = false,
  children,
}: {
  title: string;
  subtitle: string;
  user: string;
  userRole: string;
  items: NavItem[];
  dark?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
  const muted = dark ? "text-white/65" : "text-ink-3";

  const lines = (top: string, bottom: string) => (
    <div className="min-w-0">
      <p className="truncate font-medium">{top}</p>
      <p className={`truncate text-[13px] ${muted}`}>{bottom}</p>
    </div>
  );
  const nav = (
    <>
      <nav aria-label="Main" className="space-y-0.5">
        {items.map(({ href, label, icon, heading }) => (
          <Fragment key={href}>
            {heading && <p className={`px-3 pt-6 pb-2 text-[13px] ${muted}`}>{heading}</p>}
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex h-9 max-md:h-11 items-center gap-2.5 rounded-lg px-3 transition-colors ${
                dark
                  ? "text-white/75 hover:bg-white/10 aria-[current]:bg-white/15 aria-[current]:text-white"
                  : "text-ink-2 hover:bg-line/60 aria-[current]:bg-surface aria-[current]:font-medium aria-[current]:text-ink aria-[current]:ring-1 aria-[current]:ring-line"
              }`}
            >
              <Icon name={icon} />
              {label}
            </Link>
          </Fragment>
        ))}
      </nav>
      <div className={`mt-6 border-t pt-4 md:mt-auto ${dark ? "border-white/15" : "border-line"}`}>
        <div className="px-3 pb-2">{lines(user, userRole)}</div>
        <LogoutButton dark={dark} />
      </div>
    </>
  );
  const heading = (
    <div className="flex min-w-0 items-center gap-3">
      <Mark dark={dark} />
      {lines(title, subtitle)}
    </div>
  );
  const frame = dark ? "bg-ink text-white" : "border-line bg-sunken";

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      <aside className={`sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r p-3 md:flex ${frame}`}>
        <div className="px-3 pt-3 pb-6">{heading}</div>
        {nav}
      </aside>
      {/* Keyed by path, so the menu closes itself after navigating. */}
      <details key={pathname} className={`border-b md:hidden ${frame}`}>
        <summary className="flex h-16 list-none items-center justify-between gap-4 px-4">
          {heading}
          <span className="font-medium">Menu</span>
        </summary>
        <div className="px-1 pb-3">{nav}</div>
      </details>
      <main className="mx-auto w-full max-w-7xl min-w-0 px-4 py-8 md:px-8">{children}</main>
    </div>
  );
}

export function LogoutButton({ dark = false }: { dark?: boolean }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      className={`flex h-9 max-md:h-11 w-full items-center gap-2.5 rounded-lg px-3 transition-colors ${dark ? "text-white/75 hover:bg-white/10" : "text-ink-2 hover:bg-line/60"}`}
      onClick={async () => {
        setPending(true);
        try {
          await api("POST", "/api/auth/logout");
          // A full load, so no signed-in page stays in the router cache.
          window.location.assign("/login");
        } catch (err) {
          toast(errorMessage(err), true);
          setPending(false);
        }
      }}
    >
      <Icon name="logout" />
      Log out
    </button>
  );
}
