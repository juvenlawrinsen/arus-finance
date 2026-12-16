"use client";

import { formatMoney } from "@/lib/domain/money";
import type { CategoryBreakdownItem } from "@/lib/services/reports";
import type { CurrencyCode } from "@/types/models";

export interface CategoryBreakdownChartProps {
  items: CategoryBreakdownItem[];
  totalExpense: number;
  currency: CurrencyCode;
}

export function CategoryBreakdownChart({
  items,
  totalExpense,
  currency,
}: CategoryBreakdownChartProps) {
  if (items.length === 0 || totalExpense <= 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-md border border-ledger-border bg-ledger-row text-xs text-ink-muted">
        No expense categories recorded in this period.
      </div>
    );
  }

  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 64;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const slices = items.map((item) => {
    const fraction = item.total / totalExpense;
    const dashLength = fraction * circumference;
    const slice = {
      ...item,
      dashLength,
      dashOffset: -cumulativeOffset,
    };
    cumulativeOffset += dashLength;
    return slice;
  });

  return (
    <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[190px_1fr]">
      <div className="relative mx-auto flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label="Expense breakdown by category ring chart"
        >
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#EEF2F0"
            strokeWidth={strokeWidth}
          />
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {slices.map((slice) => (
              <circle
                key={slice.name}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${slice.dashLength} ${circumference}`}
                strokeDashoffset={slice.dashOffset}
              />
            ))}
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-ink-muted">Total spend</span>
          <span className="mt-0.5 text-xs font-semibold text-ink tabular-nums">
            {formatMoney(totalExpense, currency)}
          </span>
        </div>
      </div>

      <div className="divide-y divide-ledger-border border-t border-b border-ledger-border">
        {items.slice(0, 8).map((item) => (
          <div key={item.name} className="flex items-center justify-between py-2 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate font-medium text-ink">{item.name}</span>
            </div>
            <div className="flex items-center gap-4 shrink-0 tabular-nums">
              <span className="text-ink-muted">{item.percentage.toFixed(1)}%</span>
              <span className="w-28 text-right font-medium text-ink">
                {formatMoney(item.total, currency)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
