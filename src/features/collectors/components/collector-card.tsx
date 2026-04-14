"use client";

import * as React from "react";
import { RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type CollectorStatus = "idle" | "running" | "success" | "error";

type CollectorProgressRow = {
  label: string;
  value: number;
  helperText?: string;
};

type CollectorCardProps = {
  icon: React.ReactNode;
  iconColor?: string;
  title: string;
  description: string;
  status: CollectorStatus;
  statusText?: string;
  progress?: number;
  progressRows?: CollectorProgressRow[];
  onSync: () => void;
  syncDisabled?: boolean;
  syncLabel?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
};

export function CollectorCard({
  icon,
  iconColor,
  title,
  description,
  status,
  statusText,
  progress,
  progressRows,
  onSync,
  syncDisabled,
  syncLabel = "Sync",
  action,
  children,
}: CollectorCardProps) {
  const isRunning = status === "running";
  const hasProgress = typeof progress === "number";
  const hasProgressRows = Boolean(progressRows && progressRows.length > 0);
  const boundedProgress = Math.max(0, Math.min(100, progress ?? 0));

  return (
    <section
      className={cn(
        "group relative self-start flex flex-col rounded-[24px] border transition-all duration-300",
        "bg-[color:var(--surface)] shadow-[0_24px_48px_rgba(18,34,57,0.08)]",
        isRunning
          ? "border-[color:var(--brand)]/40 shadow-[0_24px_48px_rgba(38,76,131,0.12)]"
          : "border-[color:var(--border)] hover:border-[color:var(--border-strong)] hover:shadow-[0_28px_56px_rgba(18,34,57,0.12)]",
      )}
    >
      {/* Card header */}
      <div className="flex items-center gap-3.5 p-4 md:p-5">
        {/* Icon */}
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]",
            "bg-[color:var(--surface-subtle)] text-[color:var(--brand-strong)]",
          )}
          style={iconColor ? { color: iconColor } : undefined}
        >
          {icon}
        </div>

        {/* Title + description */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold tracking-tight text-[color:var(--foreground)] md:text-lg">
              {title}
            </h3>
          </div>
          <p className="mt-0.5 text-xs leading-5 text-[color:var(--muted-foreground)] md:text-sm">
            {description}
          </p>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          {action}
          <Button
            onClick={onSync}
            disabled={syncDisabled || isRunning}
            className="h-10 w-10 shrink-0 rounded-[12px] p-0"
            title={syncLabel}
          >
            <RefreshCcw className={cn("h-4 w-4", isRunning && "animate-spin")} />
          </Button>
        </div>
      </div>

      {children ? <div className="px-4 pb-4 md:px-5">{children}</div> : null}

      {/* Progress bar — shown only when running */}
      {isRunning && hasProgressRows ? (
        <div className="space-y-3 px-4 pb-3 md:px-5">
          {progressRows?.map((row) => {
            const boundedValue = Math.max(0, Math.min(100, row.value));

            return (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                    {row.label}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-[color:var(--brand-strong)]">
                    {boundedValue}%
                  </span>
                </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
                  <div
                    className="h-full rounded-full bg-[linear-gradient(90deg,#496d9e_0%,#29486f_100%)] transition-[width] duration-300"
                    style={{ width: `${boundedValue}%` }}
                  />
                </div>
                {row.helperText ? (
                  <p className="text-xs text-[color:var(--muted-foreground)]">
                    {row.helperText}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : isRunning && hasProgress ? (
        <div className="px-4 pb-2 md:px-5">
          <div className="flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#496d9e_0%,#29486f_100%)] transition-[width] duration-300"
                style={{ width: `${boundedProgress}%` }}
              />
            </div>
            <span className="text-xs font-semibold tabular-nums text-[color:var(--brand-strong)]">
              {boundedProgress}%
            </span>
          </div>
          {statusText ? (
            <p className="mt-1.5 truncate text-xs text-[color:var(--muted-foreground)]">
              {statusText}
            </p>
          ) : null}
        </div>
      ) : isRunning && statusText ? (
        <div className="px-4 pb-2 md:px-5">
          <p className="truncate text-xs text-[color:var(--muted-foreground)]">{statusText}</p>
        </div>
      ) : null}

    </section>
  );
}
