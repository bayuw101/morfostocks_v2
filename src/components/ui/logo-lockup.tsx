import { cn } from "@/lib/cn";

type LogoLockupProps = {
  compact?: boolean;
  className?: string;
};

export function LogoLockup({ compact = false, className }: LogoLockupProps) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="flex items-center justify-center overflow-hidden">
        <img
          src="/favicon.svg"
          alt="Morfostocks Logo"
          className="h-9 w-9 object-contain"
        />
      </div>
      {!compact ? (
        <div className="space-y-0.5">
          <p className="font-display text-base font-semibold tracking-tight text-white">
            Morfostocks V2
          </p>
          <p className="text-[11px] uppercase tracking-[0.16em] text-white/58">
            Research Workspace
          </p>
        </div>
      ) : null}
    </div>
  );
}
