"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

type TabsContextValue = {
  value: string;
  setValue: (value: string) => void;
  variant: "default" | "line";
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const context = React.useContext(TabsContext);
  if (!context) {
    throw new Error("Tabs components must be used within <Tabs />");
  }

  return context;
}

type TabsProps = {
  value?: string;
  defaultValue: string;
  onValueChange?: (value: string) => void;
  variant?: "default" | "line";
  className?: string;
  children: React.ReactNode;
};

export function Tabs({
  value,
  defaultValue,
  onValueChange,
  variant = "default",
  className,
  children,
}: TabsProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
  const currentValue = value ?? uncontrolledValue;

  const setValue = React.useCallback(
    (nextValue: string) => {
      if (value === undefined) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [onValueChange, value],
  );

  return (
    <TabsContext.Provider value={{ value: currentValue, setValue, variant }}>
      <div className={cn("flex flex-col gap-4", className)}>{children}</div>
    </TabsContext.Provider>
  );
}

type TabsListProps = {
  className?: string;
  children: React.ReactNode;
};

export function TabsList({ className, children }: TabsListProps) {
  const { variant } = useTabsContext();

  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex w-fit items-center gap-1.5",
        variant === "default"
          ? "rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
          : "gap-5 border-b border-[color:var(--border)] pb-0.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

type TabsTriggerProps = {
  value: string;
  className?: string;
  children: React.ReactNode;
};

export function TabsTrigger({ value, className, children }: TabsTriggerProps) {
  const { value: currentValue, setValue, variant } = useTabsContext();
  const active = currentValue === value;

  return (
    <button
      type="button"
      onClick={() => setValue(value)}
      role="tab"
      aria-selected={active}
      data-state={active ? "active" : "inactive"}
      className={cn(
        "inline-flex items-center justify-center rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200",
        variant === "default"
          ? active
            ? "bg-[color:var(--surface)] text-[color:var(--brand-strong)] shadow-[0_10px_18px_rgba(10,20,34,0.08)]"
            : "text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
          : active
            ? "rounded-none border-b-2 border-[color:var(--brand)] px-1 pb-3 pt-2 text-[color:var(--brand-strong)]"
            : "rounded-none border-b-2 border-transparent px-1 pb-3 pt-2 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
        className,
      )}
    >
      {children}
    </button>
  );
}

type TabsContentProps = {
  value: string;
  className?: string;
  children?: React.ReactNode;
};

export function TabsContent({ value, className, children }: TabsContentProps) {
  const { value: currentValue } = useTabsContext();

  if (currentValue !== value) return null;

  return (
    <div role="tabpanel" className={cn("outline-none", className)}>
      {children}
    </div>
  );
}
