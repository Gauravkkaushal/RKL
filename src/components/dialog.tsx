"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { Icon } from "./icons";
import { useToast } from "./toast";

/** A button that opens a native modal dialog (focus trap and Esc come from the browser). */
export function Dialog({
  label,
  title,
  className = "btn btn-primary",
  disabled,
  onClose,
  children,
}: {
  label: ReactNode;
  title: string;
  className?: string;
  disabled?: boolean;
  onClose?: () => void;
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
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <dialog
          ref={ref}
          aria-labelledby={titleId}
          onClose={() => {
            setOpen(false);
            onClose?.();
          }}
          className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-5 text-left text-sm whitespace-normal text-ink shadow-xl sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3">
            <h2 id={titleId} className="min-w-0 text-lg font-semibold tracking-tight wrap-anywhere">
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close"
              className="grid size-11 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-sunken sm:size-8"
              onClick={() => ref.current?.close()}
            >
              <Icon name="close" />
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
    <Dialog label={label} title={title} className={className} onClose={() => setTyped("")}>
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
