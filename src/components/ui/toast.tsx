import { AlertCircle, CircleCheckBig, Info, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type ToastTone = "info" | "success" | "warning" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastItem = {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  action?: ToastAction;
};

const toastToneStyles: Record<
  ToastTone,
  {
    wrapper: string;
    icon: string;
  }
> = {
  info: {
    wrapper: "border-[color:var(--border-strong)] bg-[color:var(--surface)]",
    icon: "bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]",
  },
  success: {
    wrapper: "border-[color:var(--success)] bg-[color:var(--surface)]",
    icon: "bg-[color:var(--success-soft)] text-[color:var(--success)]",
  },
  warning: {
    wrapper: "border-[color:var(--warning)] bg-[color:var(--surface)]",
    icon: "bg-[color:var(--warning-soft)] text-[color:var(--warning)]",
  },
  error: {
    wrapper: "border-[color:var(--danger)] bg-[color:var(--surface)]",
    icon: "bg-[color:var(--danger-soft)] text-[color:var(--danger)]",
  },
};

const toastIcons = {
  info: Info,
  success: CircleCheckBig,
  warning: TriangleAlert,
  error: AlertCircle,
} as const;

type ToastProps = {
  toast: ToastItem;
  onDismiss: (id: string) => void;
};

export function Toast({ toast, onDismiss }: ToastProps) {
  const Icon = toastIcons[toast.tone];
  const toneStyle = toastToneStyles[toast.tone];

  return (
    <div
      className={cn(
        "w-full rounded-[22px] border p-3 shadow-[0_22px_48px_rgba(8,16,28,0.18)] backdrop-blur-xl",
        toneStyle.wrapper,
      )}
    >
      <div className="flex items-start gap-3">
        <div className={cn("mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl", toneStyle.icon)}>
          <Icon className="h-4.5 w-4.5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-[color:var(--foreground)]">{toast.title}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[color:var(--muted-foreground)] transition-colors hover:bg-[color:var(--surface-subtle)] hover:text-[color:var(--foreground)]"
              aria-label="Dismiss toast"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {toast.description ? (
            <p className="mt-1 text-sm leading-6 text-[color:var(--muted-foreground)]">
              {toast.description}
            </p>
          ) : null}

          {toast.action ? (
            <div className="mt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  toast.action?.onClick();
                  onDismiss(toast.id);
                }}
              >
                {toast.action.label}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
