import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";

type Tone = "success" | "error" | "info";
interface Toast { id: number; tone: Tone; text: string }
interface ToastValue {
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
}

const ToastContext = createContext<ToastValue | null>(null);

/** Success and error notifications for the admin area. Announced to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((tone: Tone, text: string) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, tone, text }]);
    window.setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), tone === "error" ? 7000 : 4000);
  }, []);
  const value = useMemo<ToastValue>(() => ({
    success: (text) => push("success", text),
    error: (text) => push("error", text),
    info: (text) => push("info", text),
  }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-[60] flex w-[min(24rem,92vw)] flex-col gap-2">
        {toasts.map((toast) => (
          <div key={toast.id} className="shadow-lg">
            <Alert tone={toast.tone === "error" ? "error" : toast.tone === "success" ? "success" : "info"}>{toast.text}</Alert>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const context = useContext(ToastContext);
  // Outside the provider (isolated tests), messages are dropped rather than crashing the page.
  return context ?? { success: () => undefined, error: () => undefined, info: () => undefined };
}
