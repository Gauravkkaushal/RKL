"use client";

import { BackButton } from "@/components/back-button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-[28px] leading-9">This page didn't load</h1>
      <p className="mt-2 mb-6 text-ink-2">Something went wrong on our side. Your data is safe.</p>
      <div className="flex justify-center gap-2">
        <BackButton fallback="/" />
        <button className="btn btn-primary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
