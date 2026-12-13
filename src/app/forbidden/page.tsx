import Link from "next/link";
import { BackButton } from "@/components/back-button";

const MESSAGES: Record<string, string> = {
  FEATURE_NOT_IN_PLAN:
    "Your current plan doesn't include this feature. An organization admin can upgrade it from Plans.",
  SUBSCRIPTION_INACTIVE: "Your subscription has expired. An organization admin can renew it from Plans.",
};

export default async function Forbidden({ searchParams }: PageProps<"/forbidden">) {
  const { code } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-[28px] leading-9">You can't open this page</h1>
      <p className="mt-2 mb-6 text-ink-2">{MESSAGES[String(code)] ?? "Your role doesn't have access to it."}</p>
      <div className="flex justify-center gap-2">
        <BackButton fallback="/" />
        <Link className="btn btn-primary" href="/">
          Go home
        </Link>
      </div>
    </main>
  );
}
