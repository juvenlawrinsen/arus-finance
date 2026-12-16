"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { CategoryBreakdownChart } from "@/components/charts/CategoryBreakdownChart";
import { MonthlyCashflowChart } from "@/components/charts/MonthlyCashflowChart";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatMoney } from "@/lib/domain/money";
import type { ReportsSummary } from "@/lib/services/reports";
import type { CurrencyCode } from "@/types/models";

export interface ReportsClientProps {
  initialSummary: ReportsSummary;
  currency: CurrencyCode;
}

export function ReportsClient({ initialSummary, currency }: ReportsClientProps) {
  const [summary, setSummary] = useState<ReportsSummary>(initialSummary);
  const [months, setMonths] = useState<3 | 6 | 12>(
    initialSummary.months === 3 || initialSummary.months === 12 ? initialSummary.months : 6
  );
  const [loading, setLoading] = useState(false);

  async function switchPeriod(nextMonths: 3 | 6 | 12) {
    setMonths(nextMonths);
    setLoading(true);
    try {
      const res = await fetch(`/api/reports/summary?months=${nextMonths}`);
      if (res.ok) {
        const data = (await res.json()) as ReportsSummary;
        setSummary(data);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ledger-border bg-surface p-4">
        <div className="flex rounded-md border border-ledger-border bg-ledger-row p-0.5">
          {([3, 6, 12] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={loading}
              onClick={() => switchPeriod(m)}
              className={`rounded px-3 py-1 text-xs font-medium tabular-nums transition-colors ${
                months === m
                  ? "bg-surface text-ink border border-ledger-border"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {m}M
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/reports/export?format=csv"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-ledger-border bg-surface px-3 text-xs font-medium text-ink hover:bg-ledger-row"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <a
            href="/api/reports/export?format=json"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-ledger-border bg-surface px-3 text-xs font-medium text-ink hover:bg-ledger-row"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print report
          </Button>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total income ({months}M)</p>
          <p className="mt-1.5 text-lg font-semibold text-jade tabular-nums">
            {formatMoney(summary.totalIncome, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total expenses ({months}M)</p>
          <p className="mt-1.5 text-lg font-semibold text-crimson tabular-nums">
            {formatMoney(summary.totalExpense, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Net cashflow</p>
          <p
            className={`mt-1.5 text-lg font-semibold tabular-nums ${
              summary.netCashflow >= 0 ? "text-jade" : "text-crimson"
            }`}
          >
            {formatMoney(summary.netCashflow, currency, { signed: true })}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Average savings rate</p>
          <p className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {summary.averageSavingsRate.toFixed(1)}%
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Expense breakdown by category</h2>
          <p className="mb-4 text-xs text-ink-muted">Distribution across active spending categories</p>
          <CategoryBreakdownChart
            items={summary.categoryBreakdown}
            totalExpense={summary.totalExpense}
            currency={currency}
          />
        </section>

        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Monthly cashflow trend</h2>
          <p className="mb-4 text-xs text-ink-muted">Inflows versus outflows over the selected period</p>
          <MonthlyCashflowChart data={summary.monthlySeries} currency={currency} />
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Top merchants</h2>
          <p className="mb-3 text-xs text-ink-muted">Highest cumulative spend by merchant</p>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ledger-border text-ink-muted">
                <th className="py-2 font-medium">Merchant</th>
                <th className="py-2 text-right font-medium">Transactions</th>
                <th className="py-2 text-right font-medium">Total spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ledger-border">
              {summary.topMerchants.map((m) => (
                <tr key={m.merchant}>
                  <td className="py-2.5 font-medium text-ink">{m.merchant}</td>
                  <td className="py-2.5 text-right text-ink-muted tabular-nums">{m.count}</td>
                  <td className="py-2.5 text-right font-medium text-ink tabular-nums">
                    {formatMoney(m.total, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Account distribution</h2>
          <p className="mb-3 text-xs text-ink-muted">Live balances across liquid and credit accounts</p>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ledger-border text-ink-muted">
                <th className="py-2 font-medium">Account</th>
                <th className="py-2 font-medium">Liquidity</th>
                <th className="py-2 text-right font-medium">Current balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ledger-border">
              {summary.accounts.map((acc) => (
                <tr key={acc.id}>
                  <td className="py-2.5 font-medium text-ink">{acc.name}</td>
                  <td className="py-2.5">
                    <Badge tone={acc.is_liquid === 1 ? "jade" : "neutral"}>
                      {acc.is_liquid === 1 ? "Liquid" : "Credit / Non-liquid"}
                    </Badge>
                  </td>
                  <td
                    className={`py-2.5 text-right font-medium tabular-nums ${
                      acc.current_balance < 0 ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {formatMoney(acc.current_balance, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
