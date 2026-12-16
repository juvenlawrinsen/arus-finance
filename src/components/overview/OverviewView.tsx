"use client";

import Link from "next/link";
import { MonthlyCashflowChart } from "@/components/charts/MonthlyCashflowChart";
import { Badge } from "@/components/ui/Badge";
import type { ForecastResult } from "@/lib/domain/forecast";
import { formatCompactMoney, formatMoney } from "@/lib/domain/money";
import type { MonthlyCashflowPoint } from "@/lib/services/reports";
import type {
  AccountWithBalance,
  CurrencyCode,
  EvaluatedBudget,
  RecurringItem,
  TransactionWithRelations,
} from "@/types/models";

export interface OverviewViewProps {
  currency: CurrencyCode;
  safetyThreshold: number;
  accounts: AccountWithBalance[];
  monthlySeries: MonthlyCashflowPoint[];
  budgets: EvaluatedBudget[];
  upcomingRecurring: RecurringItem[];
  recentTransactions: TransactionWithRelations[];
  forecast90: ForecastResult;
}

export function OverviewView({
  currency,
  safetyThreshold,
  accounts,
  monthlySeries,
  budgets,
  upcomingRecurring,
  recentTransactions,
  forecast90,
}: OverviewViewProps) {
  const liquidBalance = accounts
    .filter((a) => a.is_liquid === 1)
    .reduce((sum, a) => sum + a.current_balance, 0);

  const totalNetWorth = accounts.reduce((sum, a) => sum + a.current_balance, 0);
  const currentMonth = monthlySeries[monthlySeries.length - 1] ?? {
    income: 0,
    expense: 0,
    net: 0,
    savingsRate: 0,
    label: "Current",
  };

  const ninetyDayPoint = forecast90.scenario[forecast90.scenario.length - 1];
  const runwayLabel =
    forecast90.summary.runwayMonths === null
      ? "Sustainable"
      : `${forecast90.summary.runwayMonths} months`;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-ledger-border bg-surface p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-ink-muted">Net cash position & 90-day outlook</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-4">
              <span className="text-2xl font-semibold text-ink tabular-nums">
                {formatMoney(totalNetWorth, currency)}
              </span>
              {ninetyDayPoint ? (
                <span className="text-xs text-ink-muted tabular-nums">
                  Projected 90-day liquid balance:{" "}
                  <strong className="font-semibold text-jade">
                    {formatMoney(ninetyDayPoint.endingBalance, currency)}
                  </strong>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={liquidBalance >= safetyThreshold ? "jade" : "amber"}>
              {liquidBalance >= safetyThreshold
                ? "Above safety threshold"
                : "Below safety threshold"}
            </Badge>
            <Link
              href="/forecast"
              className="rounded-md border border-ledger-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-ledger-row"
            >
              Open forecast studio
            </Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Liquid balance</p>
          <p className="mt-2 text-xl font-semibold text-ink tabular-nums">
            {formatCompactMoney(liquidBalance, currency)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            {formatMoney(liquidBalance, currency)}
          </p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Month net cashflow ({currentMonth.label})</p>
          <p
            className={`mt-2 text-xl font-semibold tabular-nums ${
              currentMonth.net >= 0 ? "text-jade" : "text-crimson"
            }`}
          >
            {formatMoney(currentMonth.net, currency, { signed: true })}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            In {formatCompactMoney(currentMonth.income, currency)} / Out{" "}
            {formatCompactMoney(currentMonth.expense, currency)}
          </p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Savings rate</p>
          <p className="mt-2 text-xl font-semibold text-ink tabular-nums">
            {currentMonth.savingsRate.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-ink-subtle">Share of monthly inflow retained</p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Projected runway</p>
          <p className="mt-2 text-xl font-semibold text-ink tabular-nums">{runwayLabel}</p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            Reserve: {forecast90.summary.cashReserveMonths} months of burn
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">6-month cashflow ledger</h2>
              <p className="text-xs text-ink-muted">Monthly inflows versus outflows excluding transfers</p>
            </div>
            <Link href="/reports" className="text-xs font-medium text-jade hover:underline">
              View reports
            </Link>
          </div>
          <MonthlyCashflowChart data={monthlySeries} currency={currency} />
        </section>

        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Budget pace monitor</h2>
              <p className="text-xs text-ink-muted">Current month spending velocity</p>
            </div>
            <Link href="/budgets" className="text-xs font-medium text-jade hover:underline">
              Manage budgets
            </Link>
          </div>

          {budgets.length === 0 ? (
            <p className="text-xs text-ink-muted">No budgets configured for this month.</p>
          ) : (
            <div className="space-y-3">
              {budgets.slice(0, 5).map((b) => {
                const tone =
                  b.status === "exceeded"
                    ? "crimson"
                    : b.status === "at_risk"
                      ? "amber"
                      : "jade";
                const label =
                  b.status === "exceeded"
                    ? "Exceeded"
                    : b.status === "at_risk"
                      ? "Spending fast"
                      : "On track";
                const widthPct = Math.min(100, b.percentUsed);

                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">{b.category_name}</span>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ledger-row">
                      <div
                        className={`h-full rounded-full ${
                          b.status === "exceeded"
                            ? "bg-crimson"
                            : b.status === "at_risk"
                              ? "bg-amber"
                              : "bg-jade"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-ink-muted tabular-nums">
                      <span>{formatMoney(b.spent, currency)} spent</span>
                      <span>Limit {formatMoney(b.limit_amount, currency)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.5fr]">
        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Upcoming recurring items</h2>
              <p className="text-xs text-ink-muted">Expected commitments over the next 30 days</p>
            </div>
            <Link href="/forecast" className="text-xs font-medium text-jade hover:underline">
              Configure
            </Link>
          </div>

          {upcomingRecurring.length === 0 ? (
            <p className="text-xs text-ink-muted">No upcoming recurring items in the next 30 days.</p>
          ) : (
            <div className="divide-y divide-ledger-border">
              {upcomingRecurring.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-ink">{item.merchant}</p>
                    <p className="text-ink-muted tabular-nums">
                      Due {item.next_due_date} ({item.cadence})
                    </p>
                  </div>
                  <span
                    className={`font-medium tabular-nums ${
                      item.type === "income" ? "text-jade" : "text-ink"
                    }`}
                  >
                    {formatMoney(item.type === "income" ? item.amount : -item.amount, currency, {
                      signed: true,
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Recent transactions</h2>
              <p className="text-xs text-ink-muted">Latest ledger entries across all accounts</p>
            </div>
            <Link href="/transactions" className="text-xs font-medium text-jade hover:underline">
              View full ledger
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ledger-border text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Merchant</th>
                  <th className="py-2 pr-3 font-medium">Account</th>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ledger-border">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-ledger-row">
                    <td className="py-2.5 pr-3 text-ink-muted tabular-nums whitespace-nowrap">
                      {tx.occurred_at}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-ink">{tx.merchant}</td>
                    <td className="py-2.5 pr-3 text-ink-muted">{tx.account_name}</td>
                    <td className="py-2.5 pr-3 text-ink-muted">
                      {tx.category_name ?? "Uncategorized"}
                    </td>
                    <td
                      className={`py-2.5 text-right font-medium tabular-nums whitespace-nowrap ${
                        tx.type === "transfer"
                          ? "text-ink-muted"
                          : tx.signed_amount >= 0
                            ? "text-jade"
                            : "text-ink"
                      }`}
                    >
                      {formatMoney(tx.signed_amount, currency, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
