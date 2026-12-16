"use client";

import { useState } from "react";
import { formatCompactMoney, formatMoney } from "@/lib/domain/money";
import type { MonthlyCashflowPoint } from "@/lib/services/reports";
import type { CurrencyCode } from "@/types/models";

export interface MonthlyCashflowChartProps {
  data: MonthlyCashflowPoint[];
  currency: CurrencyCode;
}

export function MonthlyCashflowChart({ data, currency }: MonthlyCashflowChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center rounded-md border border-ledger-border bg-ledger-row text-xs text-ink-muted">
        No monthly cashflow activity in this window.
      </div>
    );
  }

  const width = 680;
  const height = 260;
  const padLeft = 68;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.income, d.expense])
  );
  const yMax = maxVal * 1.15;

  const yAt = (val: number) => padTop + plotH - (val / yMax) * plotH;
  const groupW = plotW / data.length;
  const barW = Math.min(24, Math.max(10, groupW * 0.28));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * yMax);
  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-jade" />
            <span>Inflow</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-crimson" />
            <span>Outflow</span>
          </span>
        </div>
        {active ? (
          <div className="tabular-nums text-xs">
            <span className="font-medium text-ink">{active.label}</span>
            <span className="ml-3 text-jade">In: {formatMoney(active.income, currency)}</span>
            <span className="ml-3 text-crimson">Out: {formatMoney(active.expense, currency)}</span>
            <span className="ml-3 text-ink-muted">
              Net: {formatMoney(active.net, currency, { signed: true })}
            </span>
          </div>
        ) : (
          <span className="text-xs text-ink-subtle">Hover a month to inspect cashflow</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Monthly inflow and outflow comparison bar chart"
          className="h-auto w-full min-w-[460px]"
        >
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#DCE4E0"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-ink-muted text-[10px] tabular-nums"
                >
                  {formatCompactMoney(tick, currency)}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const centerX = padLeft + idx * groupW + groupW / 2;
            const inY = yAt(d.income);
            const outY = yAt(d.expense);
            const baseY = yAt(0);
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={d.month}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {isHovered ? (
                  <rect
                    x={padLeft + idx * groupW + 2}
                    y={padTop}
                    width={groupW - 4}
                    height={plotH}
                    fill="#F6F8F7"
                    rx={4}
                  />
                ) : null}
                <rect
                  x={centerX - barW - 2}
                  y={inY}
                  width={barW}
                  height={Math.max(1, baseY - inY)}
                  fill="#0E7C66"
                  rx={2}
                />
                <rect
                  x={centerX + 2}
                  y={outY}
                  width={barW}
                  height={Math.max(1, baseY - outY)}
                  fill="#C43E3E"
                  rx={2}
                />
                <text
                  x={centerX}
                  y={height - 12}
                  textAnchor="middle"
                  className="fill-ink-muted text-[10px] tabular-nums"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
