import { BackButton } from "@/components/back-button";
import { LogoutButton } from "@/components/shell";

export default function Suspended() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-[28px] leading-9">Your organization is suspended</h1>
      <p className="mt-2 mb-6 text-ink-2">
        Nobody in it can use the workspace until the platform reactivates it. Your data is kept.
      </p>
      <div className="flex items-center justify-center gap-2">
        <BackButton />
        <div className="w-28">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
