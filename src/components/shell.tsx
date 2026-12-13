"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { BackButton } from "./back-button";
import { Icon, type IconName } from "./icons";
import { useToast } from "./toast";
import { Avatar, Mark } from "./ui";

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
  const current = items.find(({ href }) => isActive(href));
  const home = dark ? "/admin" : "/dashboard";
  const backFallback = current && current.href !== pathname ? current.href : home;
  const muted = dark ? "text-white/70" : "text-ink-3";

  const lines = (top: string, bottom: string) => (
    <div className="min-w-0">
      <p className="truncate font-medium">{top}</p>
      <p className={`truncate text-xs ${muted}`}>{bottom}</p>
    </div>
  );
  const nav = (
    <>
      <nav aria-label="Main" className="space-y-1">
        {items.map(({ href, label, icon, heading }) => (
          <Fragment key={href}>
            {heading && <p className={`px-3 pt-4 pb-1.5 text-xs font-medium ${muted}`}>{heading}</p>}
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex min-h-9 max-lg:min-h-11 items-center gap-2.5 rounded-lg px-3 font-medium transition-colors ${
                dark
                  ? "text-white/80 hover:bg-white/10 focus-visible:outline-white aria-[current]:bg-white/15 aria-[current]:text-white"
                  : "text-ink-2 hover:bg-sunken aria-[current]:bg-brand-soft aria-[current]:text-brand-deep"
              }`}
            >
              <Icon name={icon} />
              {label}
            </Link>
          </Fragment>
        ))}
      </nav>
      <div className={`mt-5 border-t pt-3 lg:mt-auto ${dark ? "border-white/15" : "border-line"}`}>
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar name={user} />
          {lines(user, userRole)}
        </div>
        <LogoutButton dark={dark} />
      </div>
    </>
  );
  const frame = dark ? "border-console bg-console text-white" : "border-line bg-page";

  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3"
        href="#main-content"
      >
        Skip to main content
      </a>
      <aside className={`sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r px-3 py-4 lg:flex ${frame}`}>
        <Link
          href={home}
          className={`mb-5 flex w-fit items-center gap-2.5 rounded-lg px-2 py-1.5 text-base font-semibold tracking-tight ${dark ? "focus-visible:outline-white" : ""}`}
        >
          <Mark dark={dark} />
          Tenantly
        </Link>
        <div
          className={`mb-5 rounded-lg border px-3 py-2.5 ${dark ? "border-white/15 bg-white/5" : "border-line bg-surface"}`}
        >
          {lines(dark ? "Master Admin" : title, subtitle)}
        </div>
        {nav}
      </aside>
      {/* Keyed by path, so the menu closes itself after navigating. */}
      <details key={pathname} className={`sticky top-0 z-20 border-b lg:hidden ${frame}`}>
        <summary
          className={`flex min-h-16 list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden ${dark ? "focus-visible:outline-white" : ""}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <Mark dark={dark} />
            {lines(dark ? "Master Admin" : title, subtitle)}
          </div>
          <span className="flex shrink-0 items-center gap-1.5 font-medium">
            <Icon name="menu" /> Menu
          </span>
        </summary>
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto px-3 pb-3">{nav}</div>
      </details>
      <div className="min-w-0">
        <header className="hidden min-h-13 items-center gap-2.5 border-b border-line px-7 text-xs lg:flex xl:px-9">
          <span className="max-w-[45%] truncate text-ink-3">{dark ? "Master Admin" : title}</span>
          {current && (
            <>
              <span className="text-ink-3">
                <Icon name="chevron" />
              </span>
              <span className="font-medium">{current.label}</span>
            </>
          )}
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl min-w-0 px-4 py-6 sm:px-6 lg:px-7 lg:py-8 xl:px-9"
        >
          {pathname !== home && (
            <div className="mb-4">
              <BackButton fallback={backFallback} />
            </div>
          )}
          {children}
        </main>
      </div>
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
      className={`flex min-h-9 max-lg:min-h-11 w-full items-center gap-2.5 rounded-lg px-3 transition-colors ${dark ? "text-white/80 hover:bg-white/10 focus-visible:outline-white" : "text-ink-2 hover:bg-sunken"}`}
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
