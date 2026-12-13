"use client";

import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Icon } from "./icons";

function canGoBack() {
  const navigation = window.navigation;
  const index = navigation?.currentEntry?.index ?? 0;
  if (!navigation?.canGoBack || index === 0) return false;

  const previousUrl = navigation.entries()[index - 1]?.url;
  if (!previousUrl) return false;

  const previous = new URL(previousUrl);
  if (previous.origin !== window.location.origin) return false;
  if (previous.pathname === "/" || previous.pathname.startsWith("/api/")) return false;

  return previous.pathname !== window.location.pathname || previous.search !== window.location.search;
}

function subscribe(onChange: () => void) {
  const navigation = window.navigation;
  navigation?.addEventListener("currententrychange", onChange);
  return () => navigation?.removeEventListener("currententrychange", onChange);
}

const serverSnapshot = () => false;

export function BackButton({ fallback }: { fallback?: string }) {
  const router = useRouter();
  const fallbackPath = usePathname() === fallback ? undefined : fallback;
  const hasPreviousPage = useSyncExternalStore(subscribe, canGoBack, serverSnapshot);

  return (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={!hasPreviousPage && !fallbackPath}
      onClick={() => {
        if (canGoBack()) router.back();
        else if (fallbackPath) router.replace(fallbackPath);
      }}
    >
      <Icon name="back" />
      Back
    </button>
  );
}
