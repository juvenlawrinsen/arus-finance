import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "jade" | "amber" | "crimson";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-ledger-row text-ink-muted border-ledger-border",
  jade: "bg-jade-soft text-jade border-jade/25",
  amber: "bg-amber-soft text-amber border-amber/30",
  crimson: "bg-crimson-soft text-crimson border-crimson/25",
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = "neutral", children, className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
