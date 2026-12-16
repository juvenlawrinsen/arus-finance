"use client";

import { X } from "lucide-react";

export interface ToastProps {
  message: string | null;
  tone?: "success" | "error" | "info";
  onDismiss: () => void;
}

export function Toast({ message, tone = "success", onDismiss }: ToastProps) {
  if (!message) {
    return null;
  }

  const toneClasses =
    tone === "error"
      ? "border-crimson/30 bg-crimson-soft text-crimson"
      : tone === "info"
        ? "border-ledger-border bg-surface text-ink"
        : "border-jade/30 bg-jade-soft text-jade";

  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-md border px-4 py-2.5 text-sm font-medium shadow-sm ${toneClasses}`}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="rounded p-0.5 opacity-75 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
