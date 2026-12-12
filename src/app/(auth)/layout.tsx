import type { ReactNode } from "react";
import { Mark } from "@/components/ui";

const ROWS = 5;
const COLUMNS = 6;
const YOURS = 15;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-2">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-12">
        <p className="mb-12 flex items-center gap-3 text-base font-medium">
          <Mark />
          Tenantly
        </p>
        {children}
      </main>
      {/* A room of empty chairs, with one taken: yours. */}
      <div aria-hidden className="hidden flex-col items-center justify-center bg-seat p-12 lg:flex">
        <div className="grid grid-cols-6 gap-x-5 gap-y-8">
          {Array.from({ length: ROWS * COLUMNS }, (_, i) => (
            <span
              key={i}
              className={`grid size-14 place-items-center rounded-t-[20px] rounded-b-[7px] font-medium xl:size-16 ${i === YOURS ? "bg-ink text-seat" : "border-2 border-ink/25"}`}
            >
              {i === YOURS && "You"}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
