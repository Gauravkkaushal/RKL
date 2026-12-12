"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Toast = { id: number; message: string; isError: boolean };
const ToastContext = createContext<(message: string, isError?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((message: string, isError = false) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, message, isError }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 6000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" className="fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 pointer-events-none">
        {toasts.map((t) => (
          <p
            key={t.id}
            className={`max-w-sm rounded-lg px-4 py-3 text-white shadow-lg ${t.isError ? "bg-danger" : "bg-ink"}`}
          >
            {t.message}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}
