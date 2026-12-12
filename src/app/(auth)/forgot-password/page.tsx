import Link from "next/link";
import { ForgotPasswordForm } from "../forms";

export default function ForgotPassword() {
  return (
    <>
      <h1 className="mb-6 text-[28px] leading-9">Reset your password</h1>
      <ForgotPasswordForm />
      <Link className="btn-link mt-6 inline-block" href="/login">
        Back to log in
      </Link>
    </>
  );
}
