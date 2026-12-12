"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { useToast } from "./toast";

/** A button that opens a native modal dialog (focus trap and Esc come from the browser). */
export function Dialog({
  label,
  title,
  className = "btn btn-primary",
  children,
}: {
  label: ReactNode;
  title: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <dialog
          ref={ref}
          aria-labelledby={titleId}
          onClose={() => setOpen(false)}
          className="m-auto w-[calc(100%-32px)] max-w-md rounded-xl bg-surface p-6 max-sm:m-0 max-sm:mt-6 max-sm:h-[calc(100dvh-24px)] max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none text-left text-sm whitespace-normal text-ink shadow-xl"
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id={titleId} className="text-lg">
              {title}
            </h2>
            <button type="button" className="btn-link" onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
          {children(() => ref.current?.close())}
        </dialog>
      )}
    </>
  );
}

/** Calls the API, reports the result as a toast, and refreshes the page's server data. */
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  async function run(method: string, path: string, body: unknown, success: string) {
    setPending(true);
    try {
      await api(method, path, body);
      toast(success);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), true);
      router.refresh(); // the screen may be out of date, which can be why it failed
    } finally {
      setPending(false);
    }
  }
  return { run, pending };
}

export function ConfirmButton({
  label,
  title,
  message,
  confirmLabel = label,
  className = "btn-link-danger",
  danger = true,
  typeToConfirm,
  method,
  path,
  body,
  success,
}: {
  label: string;
  title: string;
  message: string;
  confirmLabel?: string;
  className?: string;
  danger?: boolean;
  /** Text the person must type first, for the actions with the widest effect. */
  typeToConfirm?: string;
  method: string;
  path: string;
  body?: unknown;
  success: string;
}) {
  const { run, pending } = useAction();
  const [typed, setTyped] = useState("");
  return (
    <Dialog label={label} title={title} className={className}>
      {(close) => (
        <>
          <p className="text-ink-2">{message}</p>
          {typeToConfirm && (
            <label className="mt-4 block">
              Type <strong className="font-medium">{typeToConfirm}</strong> to confirm
              <input
                className="input mt-1.5"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
          )}
          <div className="mt-6 flex justify-end">
            <button
              type="button"
              className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
              disabled={pending || (typeToConfirm !== undefined && typed.trim() !== typeToConfirm.trim())}
              onClick={() => run(method, path, body, success).then(close)}
            >
              {pending ? "Working…" : confirmLabel}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
