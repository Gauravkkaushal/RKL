import Link from "next/link";
import { redirect } from "next/navigation";
import { homePath } from "@/server/session";
import { LoginForm } from "../forms";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const home = await homePath();
  if (home) redirect(home);
  const { reset } = await searchParams;
  return (
    <>
      <h1 className="mb-5 text-[27px] leading-tight font-semibold tracking-tight">Log in to your workspace</h1>
      {reset && (
        <p role="status" className="mb-4 rounded-lg bg-good-soft px-3 py-2 text-good">
          Your password was changed. Log in with the new one.
        </p>
      )}
      <LoginForm />
      <div className="mt-5 flex flex-wrap justify-between gap-x-3">
        <Link className="btn-link" href="/forgot-password">
          Forgot password
        </Link>
        <Link className="btn-link" href="/register">
          Register an organization
        </Link>
      </div>
    </>
  );
}
