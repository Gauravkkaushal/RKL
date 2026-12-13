import Link from "next/link";
import { redirect } from "next/navigation";
import { homePath } from "@/server/session";
import { RegisterForm } from "../forms";

export default async function Register() {
  const home = await homePath();
  if (home) redirect(home);
  return (
    <>
      <h1 className="mb-5 text-[27px] leading-tight font-semibold tracking-tight">Register your organization</h1>
      <RegisterForm />
      <p className="mt-6 text-ink-2">
        Already registered?{" "}
        <Link className="btn-link" href="/login">
          Log in
        </Link>
      </p>
    </>
  );
}
