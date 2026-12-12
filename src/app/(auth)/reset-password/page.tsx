import { ResetPasswordForm } from "../forms";

export default async function ResetPassword({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-[28px] leading-9">Choose a new password</h1>
      <ResetPasswordForm token={String(token ?? "")} />
    </>
  );
}
