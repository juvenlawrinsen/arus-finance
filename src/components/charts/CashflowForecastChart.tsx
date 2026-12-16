"use client";

import { useState } from "react";
import type { ForecastPoint } from "@/lib/domain/forecast";
import { formatCompactMoney, formatMoney } from "@/lib/domain/money";
import type { CurrencyCode } from "@/types/models";

export interface CashflowForecastChartProps {
  baseline: ForecastPoint[];
  scenario: ForecastPoint[];
  safetyThreshold: number;
  currency: CurrencyCode;
}

export function CashflowForecastChart({
  baseline,
  scenario,
  safetyThreshold,
  currency,
}: CashflowForecastChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (scenario.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-md border border-ledger-border bg-ledger-row text-xs text-ink-muted">
        No forecast data available.
      </div>
    );
  }

  const width = 720;
  const height = 280;
  const padLeft = 72;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = [
    safetyThreshold,
    ...baseline.map((p) => p.endingBalance),
    ...scenario.flatMap((p) => [p.endingBalance, p.lowBand, p.highBand]),
  ];

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(1, rawMax - rawMin);
  const yMin = rawMin - span * 0.12;
  const yMax = rawMax + span * 0.12;

  const xAt = (idx: number) =>
    scenario.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (scenario.length - 1)) * plotW;

  const yAt = (val: number) =>
    padTop + ((yMax - val) / (yMax - yMin)) * plotH;

  const baselinePath = baseline
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(pt.endingBalance).toFixed(1)}`)
    .join(" ");

  const scenarioPath = scenario
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(pt.endingBalance).toFixed(1)}`)
    .join(" ");

  const bandPointsTop = scenario
    .map((pt, i) => `${xAt(i).toFixed(1)},${yAt(pt.highBand).toFixed(1)}`)
    .join(" ");
  const bandPointsBottom = [...scenario]
    .reverse()
    .map((pt, i) => {
      const origIdx = scenario.length - 1 - i;
      return `${xAt(origIdx).toFixed(1)},${yAt(pt.lowBand).toFixed(1)}`;
    })
    .join(" ");
  const bandPolygon = `${bandPointsTop} ${bandPointsBottom}`;

  const thresholdY = yAt(safetyThreshold);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * (yMax - yMin));
  const activePoint = hoveredIdx !== null ? scenario[hoveredIdx] : null;
  const activeBase = hoveredIdx !== null ? baseline[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-jade" />
            <span className="font-medium text-ink">What-if scenario</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-ink-subtle" />
            <span>Baseline trend</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-amber" />
            <span>Safety threshold</span>
          </span>
        </div>
        {activePoint && activeBase ? (
          <div className="tabular-nums text-xs text-ink">
            <span className="font-medium">{activePoint.label}</span>
            <span className="ml-3 text-jade">
              Scenario: {formatMoney(activePoint.endingBalance, currency)}
            </span>
            <span className="ml-3 text-ink-muted">
              Baseline: {formatMoney(activeBase.endingBalance, currency)}
            </span>
          </div>
        ) : (
          <span className="text-xs text-ink-subtle">Hover a month marker to inspect values</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Cashflow forecast projection chart comparing baseline and scenario balances"
          className="h-auto w-full min-w-[540px]"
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

          {thresholdY >= padTop && thresholdY <= padTop + plotH ? (
            <g>
              <line
                x1={padLeft}
                y1={thresholdY}
                x2={width - padRight}
                y2={thresholdY}
                stroke="#C97A16"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            </g>
          ) : null}

          <polygon points={bandPolygon} fill="#0E7C66" fillOpacity={0.1} />

          <path
            d={baselinePath}
            fill="none"
            stroke="#7A8C85"
            strokeWidth={2}
            strokeDasharray="5 4"
          />

          <path
            d={scenarioPath}
            fill="none"
            stroke="#0E7C66"
            strokeWidth={2.5}
          />

          {scenario.map((pt, idx) => {
            const cx = xAt(idx);
            const cy = yAt(pt.endingBalance);
            const showLabel = scenario.length <= 6 || idx % 2 === 0 || idx === scenario.length - 1;
            const isHovered = hoveredIdx === idx;
            return (
              <g key={pt.month}>
                {showLabel ? (
                  <text
                    x={cx}
                    y={height - 12}
                    textAnchor="middle"
                    className="fill-ink-muted text-[10px] tabular-nums"
                  >
                    {pt.label}
                  </text>
                ) : null}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 5.5 : 3.5}
                  fill={pt.endingBalance < safetyThreshold ? "#C43E3E" : "#0E7C66"}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <rect
                  x={cx - 18}
                  y={padTop}
                  width={36}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
