"use client";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentProps,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { z } from "zod";
import { ApiError, api, errorMessage } from "@/lib/api";

type Errors = Record<string, string[] | undefined>;
const FormContext = createContext<{ errors: Errors; pending: boolean }>({ errors: {}, pending: false });

/** Validates with the same schema as the server, submits, and shows field and form errors. */
export function Form<T>({
  schema,
  method = "POST",
  path,
  extra,
  prepare = (fd) => Object.fromEntries(fd),
  onDone,
  children,
  className = "space-y-3",
}: {
  schema: z.ZodType;
  method?: string;
  path: string;
  /** Values that aren't inputs, merged into the payload. */
  extra?: Record<string, unknown>;
  prepare?: (data: FormData) => Record<string, unknown>;
  onDone: (result: T) => void;
  children: ReactNode;
  className?: string;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function check(form: HTMLFormElement) {
    const payload = { ...prepare(new FormData(form)), ...extra };
    const parsed = schema.safeParse(payload);
    return { payload, fieldErrors: parsed.success ? null : (z.flattenError(parsed.error).fieldErrors as Errors) };
  }

  /** Checks one field as the person leaves it. An empty one waits for submit, so tabbing past isn't scolded. */
  function onBlur(e: FocusEvent<HTMLFormElement>) {
    const { name, value } = e.target as unknown as HTMLInputElement;
    if (!name || !value) return;
    const { fieldErrors } = check(e.currentTarget);
    setErrors((all) => ({ ...all, [name]: fieldErrors?.[name] }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fail = (fields: Errors, text: string) => {
      setErrors(fields);
      setMessage(text);
      const first = Array.from(form.elements).find((el) => fields[(el as HTMLInputElement).name]);
      (first as HTMLElement | undefined)?.focus();
    };
    const { payload, fieldErrors } = check(form);
    if (fieldErrors) return fail(fieldErrors, "");
    fail({}, "");
    setPending(true);
    try {
      onDone(await api<T>(method, path, payload));
    } catch (err) {
      fail(err instanceof ApiError ? err.fields : {}, errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormContext value={{ errors, pending }}>
      <form onSubmit={onSubmit} onBlur={onBlur} noValidate className={className}>
        {children}
        {message && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-danger">
            {message}
          </p>
        )}
      </form>
    </FormContext>
  );
}

function useField(name: string) {
  const id = useId();
  const error = useContext(FormContext).errors[name]?.[0];
  return { id, error, props: { id, name, "aria-invalid": !!error, "aria-describedby": `${id}-hint` } };
}

function Row({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children}
      {/* Always one line tall, so an error never moves the button someone is about to press. */}
      <p
        id={`${id}-hint`}
        role={error ? "alert" : undefined}
        className={`min-h-5 ${error ? "text-danger" : "text-ink-3"}`}
      >
        {error ?? hint}
      </p>
    </div>
  );
}

export function Field({
  name,
  label,
  hint,
  ...input
}: { name: string; label: string; hint?: string } & ComponentProps<"input">) {
  const { id, error, props } = useField(name);
  return (
    <Row id={id} label={label} hint={hint} error={error}>
      <input className="input" {...input} {...props} />
    </Row>
  );
}

export function SelectField({
  name,
  label,
  hint,
  children,
  ...select
}: { name: string; label: string; hint?: string } & ComponentProps<"select">) {
  const { id, error, props } = useField(name);
  return (
    <Row id={id} label={label} hint={hint} error={error}>
      <select className="input" {...select} {...props}>
        {children}
      </select>
    </Row>
  );
}

export function Submit({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { pending } = useContext(FormContext);
  return (
    <button className={`btn btn-primary ${className}`} disabled={pending}>
      {pending ? "Working…" : children}
    </button>
  );
}
