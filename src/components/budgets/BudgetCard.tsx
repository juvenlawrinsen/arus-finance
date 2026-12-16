"use client";

import { Trash2 } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { formatMoney } from "@/lib/domain/money";
import type { BudgetStatus, CurrencyCode, EvaluatedBudget } from "@/types/models";

export interface BudgetCardProps {
  budget: EvaluatedBudget;
  currency: CurrencyCode;
  onEdit?: (budget: EvaluatedBudget) => void;
  onDelete?: (budgetId: string) => void;
}

const STATUS_META: Record<BudgetStatus, { label: string; tone: BadgeTone; barClass: string }> = {
  on_track: { label: "On track", tone: "jade", barClass: "bg-jade" },
  at_risk: { label: "Spending fast", tone: "amber", barClass: "bg-amber" },
  exceeded: { label: "Exceeded", tone: "crimson", barClass: "bg-crimson" },
};

export function BudgetCard({ budget, currency, onEdit, onDelete }: BudgetCardProps) {
  const meta = STATUS_META[budget.status];
  const barWidth = Math.min(100, Math.max(0, budget.percentUsed));

  return (
    <article className="rounded-lg border border-ledger-border bg-surface p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="h-3 w-3 shrink-0 rounded-sm"
            style={{ backgroundColor: budget.category_color }}
          />
          <h3 className="truncate text-sm font-semibold text-ink">{budget.category_name}</h3>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>

      <div className="mt-4 flex items-baseline justify-between tabular-nums">
        <div>
          <span className="text-lg font-semibold text-ink">
            {formatMoney(budget.spent, currency)}
          </span>
          <span className="ml-1.5 text-xs text-ink-muted">
            of {formatMoney(budget.limit_amount, currency)}
          </span>
        </div>
        <span className="text-xs font-medium text-ink-muted">{budget.percentUsed.toFixed(1)}%</span>
      </div>

      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-ledger-row">
        <div
          className={`h-full rounded-full transition-all ${meta.barClass}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-ledger-border pt-3 text-xs tabular-nums">
        <div>
          <dt className="text-ink-muted">Remaining</dt>
          <dd className={`mt-0.5 font-medium ${budget.remaining < 0 ? "text-crimson" : "text-ink"}`}>
            {formatMoney(budget.remaining, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Daily pace</dt>
          <dd className="mt-0.5 font-medium text-ink">{formatMoney(budget.dailyPace, currency)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Projected</dt>
          <dd
            className={`mt-0.5 font-medium ${
              budget.projectedSpend > budget.limit_amount ? "text-amber" : "text-ink"
            }`}
          >
            {formatMoney(budget.projectedSpend, currency)}
          </dd>
        </div>
      </dl>

      {onEdit || onDelete ? (
        <div className="mt-4 flex items-center justify-end gap-2 border-t border-ledger-border pt-3">
          {onEdit ? (
            <button
              type="button"
              onClick={() => onEdit(budget)}
              className="text-xs font-medium text-jade hover:underline"
            >
              Edit limit
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(budget.id)}
              aria-label={`Delete ${budget.category_name} budget`}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-ink-muted hover:bg-crimson-soft hover:text-crimson"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
