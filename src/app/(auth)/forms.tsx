"use client";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { Field, Form, Submit } from "@/components/form";
import {
  acceptInviteSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordScore,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/schemas";

const PASSWORD_HINT = "At least 10 characters, with a letter and a number";

function useRedirect() {
  const router = useRouter();
  return ({ redirectTo }: { redirectTo: string }) => {
    router.replace(redirectTo);
    router.refresh();
  };
}

const STRENGTHS = ["Too short", "Weak", "Fair", "Good", "Strong"];

/** A new password, with a meter of how strong it is. */
function NewPasswordField({ label }: Pick<ComponentProps<typeof Field>, "label">) {
  const [value, setValue] = useState("");
  const score = passwordScore(value);
  return (
    <div>
      <Field
        name="password"
        label={label}
        type="password"
        autoComplete="new-password"
        hint={PASSWORD_HINT}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {value && (
        <p className="flex items-center gap-3 text-ink-2" aria-live="polite">
          <meter
            className="h-2 flex-1"
            aria-label="Password strength"
            min={0}
            max={4}
            low={2}
            high={3}
            optimum={4}
            value={score}
          />
          <span className="w-20">{STRENGTHS[score]}</span>
        </p>
      )}
    </div>
  );
}

export function LoginForm() {
  return (
    <Form schema={loginSchema} path="/api/auth/login" onDone={useRedirect()}>
      <Field name="email" label="Email" type="email" autoComplete="email" />
      <Field name="password" label="Password" type="password" autoComplete="current-password" />
      <Submit className="w-full">Log in</Submit>
    </Form>
  );
}

export function RegisterForm() {
  return (
    <Form schema={registerSchema} path="/api/auth/register" onDone={useRedirect()}>
      <Field name="name" label="Your name" autoComplete="name" />
      <Field name="email" label="Work email" type="email" autoComplete="email" />
      <NewPasswordField label="Password" />
      <Field name="organizationName" label="Organization name" autoComplete="organization" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="industry" label="Industry" hint="Optional" />
        <Field name="phone" label="Phone" type="tel" autoComplete="tel" hint="Optional" />
      </div>
      <Submit className="w-full">Create organization</Submit>
    </Form>
  );
}

export function ForgotPasswordForm() {
  const [message, setMessage] = useState("");
  if (message)
    return (
      <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-good">
        {message}
      </p>
    );
  return (
    <Form
      schema={forgotPasswordSchema}
      path="/api/auth/forgot-password"
      onDone={(r: { message: string }) => setMessage(r.message)}
    >
      <Field name="email" label="Email" type="email" autoComplete="email" />
      <Submit className="w-full">Send reset link</Submit>
    </Form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <Form schema={resetPasswordSchema} path="/api/auth/reset-password" extra={{ token }} onDone={useRedirect()}>
      <NewPasswordField label="New password" />
      <Submit className="w-full">Set new password</Submit>
    </Form>
  );
}

export function AcceptInviteForm({ token, hasAccount }: { token: string; hasAccount: boolean }) {
  return (
    <Form schema={acceptInviteSchema} path="/api/auth/accept-invite" extra={{ token }} onDone={useRedirect()}>
      {hasAccount ? (
        <Field name="password" label="Your existing password" type="password" autoComplete="current-password" />
      ) : (
        <NewPasswordField label="Choose a password" />
      )}
      <Submit className="w-full">Join</Submit>
    </Form>
  );
}
