"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BackButton } from "@/components/back-button";
import { Mark } from "@/components/ui";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const isLogin = usePathname() === "/login";

  return (
    <div className="auth-surface grid min-h-dvh place-items-center px-4 py-8 sm:py-12">
      <main className="card w-full max-w-md min-w-0 p-5 shadow-sm sm:p-8">
        <p className="mb-6 flex items-center gap-3 border-b border-line pb-5 text-base font-semibold tracking-tight">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-soft">
            <Mark />
          </span>
          Tenantly
        </p>
        {!isLogin && (
          <div className="mb-4">
            <BackButton fallback="/login" />
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
