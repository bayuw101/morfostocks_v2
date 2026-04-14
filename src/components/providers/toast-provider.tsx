"use client";

import * as React from "react";
import { Toast, type ToastAction, type ToastItem, type ToastTone } from "@/components/ui/toast";

type ToastInput = {
  title: string;
  description?: string;
  tone?: ToastTone;
  duration?: number;
  action?: ToastAction;
};

type ToastContextValue = {
  toast: (input: ToastInput) => void;
  dismissToast: (id: string) => void;
};

const ToastContext = React.createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION = 4200;

function createToastId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

type ToastProviderProps = {
  children: React.ReactNode;
};

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const timeoutMapRef = React.useRef<Map<string, number>>(new Map());

  const dismissToast = React.useCallback((id: string) => {
    const timeoutId = timeoutMapRef.current.get(id);
    if (timeoutId) {
      window.clearTimeout(timeoutId);
      timeoutMapRef.current.delete(id);
    }

    setToasts((currentToasts) => currentToasts.filter((toast) => toast.id !== id));
  }, []);

  const toast = React.useCallback(
    ({ title, description, tone = "info", duration = DEFAULT_DURATION, action }: ToastInput) => {
      const id = createToastId();
      const nextToast: ToastItem = {
        id,
        title,
        description,
        tone,
        action,
      };

      setToasts((currentToasts) => [...currentToasts, nextToast]);

      const timeoutId = window.setTimeout(() => {
        dismissToast(id);
      }, duration);

      timeoutMapRef.current.set(id, timeoutId);
    },
    [dismissToast],
  );

  React.useEffect(() => {
    const timeoutMap = timeoutMapRef.current;

    return () => {
      timeoutMap.forEach((timeoutId) => window.clearTimeout(timeoutId));
      timeoutMap.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismissToast }}>
      {children}

      <div className="pointer-events-none fixed right-4 top-4 z-[90] flex w-[min(100%,380px)] flex-col gap-3">
        {toasts.map((item) => (
          <div key={item.id} className="pointer-events-auto">
            <Toast toast={item} onDismiss={dismissToast} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);

  if (!context) {
    throw new Error("useToast must be used within <ToastProvider />");
  }

  return context;
}
