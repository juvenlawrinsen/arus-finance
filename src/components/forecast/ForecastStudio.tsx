"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { CashflowForecastChart } from "@/components/charts/CashflowForecastChart";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import {
  type ForecastHistoricalTransaction,
  generateCashflowForecast,
  type OneTimePlannedExpense,
} from "@/lib/domain/forecast";
import { formatMoney, parseMoneyInput } from "@/lib/domain/money";
import type {
  AccountWithBalance,
  Category,
  CurrencyCode,
  RecurringCadence,
  RecurringItem,
  RecurringSuggestion,
} from "@/types/models";

export interface ForecastStudioProps {
  currency: CurrencyCode;
  currentLiquidBalance: number;
  safetyThreshold: number;
  historicalTransactions: ForecastHistoricalTransaction[];
  initialRecurring: RecurringItem[];
  initialSuggestions: RecurringSuggestion[];
  accounts: AccountWithBalance[];
  categories: Category[];
}

export function ForecastStudio({
  currency,
  currentLiquidBalance,
  safetyThreshold,
  historicalTransactions,
  initialRecurring,
  initialSuggestions,
  accounts,
  categories,
}: ForecastStudioProps) {
  const router = useRouter();
  const [horizonMonths, setHorizonMonths] = useState<3 | 6 | 12>(6);
  const [monthlyIncomeDeltaRaw, setMonthlyIncomeDeltaRaw] = useState<number>(0);
  const [discretionaryCutPercent, setDiscretionaryCutPercent] = useState<number>(0);
  const [oneTimeExpenses, setOneTimeExpenses] = useState<OneTimePlannedExpense[]>([]);

  const [expenseLabel, setExpenseLabel] = useState("");
  const [expenseAmountInput, setExpenseAmountInput] = useState("");
  const [expenseMonthOffset, setExpenseMonthOffset] = useState("2");

  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>(initialRecurring);
  const [suggestions, setSuggestions] = useState<RecurringSuggestion[]>(initialSuggestions);

  const [newMerchant, setNewMerchant] = useState("");
  const [newAmountInput, setNewAmountInput] = useState("");
  const [newType, setNewType] = useState<"income" | "expense">("expense");
  const [newCadence, setNewCadence] = useState<RecurringCadence>("monthly");
  const [newDueDate, setNewDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newAccountId, setNewAccountId] = useState(accounts[0]?.id ?? "");
  const [newCategoryId, setNewCategoryId] = useState("");

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const incomeSliderStep = currency === "IDR" ? 500_000 : 10_000;
  const incomeSliderMax = currency === "IDR" ? 15_000_000 : 500_000;

  const forecast = useMemo(
    () =>
      generateCashflowForecast({
        currentLiquidBalance,
        safetyThreshold,
        recurringItems,
        historicalTransactions,
        horizonMonths,
        scenario: {
          monthlyIncomeDelta: monthlyIncomeDeltaRaw,
          discretionaryCutPercent,
          oneTimeExpenses,
        },
      }),
    [
      currentLiquidBalance,
      safetyThreshold,
      recurringItems,
      historicalTransactions,
      horizonMonths,
      monthlyIncomeDeltaRaw,
      discretionaryCutPercent,
      oneTimeExpenses,
    ]
  );

  function handleAddOneTimeExpense(event: FormEvent) {
    event.preventDefault();
    const parsed = parseMoneyInput(expenseAmountInput, currency);
    if (!expenseLabel.trim() || parsed === null || parsed <= 0) {
      return;
    }
    const offset = Math.min(horizonMonths, Math.max(1, Number(expenseMonthOffset) || 1));
    setOneTimeExpenses((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        label: expenseLabel.trim(),
        amount: parsed,
        monthOffset: offset,
      },
    ]);
    setExpenseLabel("");
    setExpenseAmountInput("");
  }

  async function refreshRecurring() {
    const res = await fetch("/api/recurring");
    if (res.ok) {
      const data = (await res.json()) as {
        items: RecurringItem[];
        suggestions: RecurringSuggestion[];
      };
      setRecurringItems(data.items);
      setSuggestions(data.suggestions);
    }
  }

  async function handleConfirmSuggestion(suggestion: RecurringSuggestion) {
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: suggestion.accountId,
        category_id: suggestion.categoryId,
        merchant: suggestion.merchant,
        type: suggestion.type,
        amount: suggestion.averageAmount,
        cadence: suggestion.cadence,
        next_due_date: suggestion.nextDueDate,
        notes: "Added from recurring pattern detector",
      }),
    });
    if (res.ok) {
      setToast(`Added ${suggestion.merchant} to recurring commitments`);
      await refreshRecurring();
      router.refresh();
    }
  }

  async function handleAddRecurring(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = parseMoneyInput(newAmountInput, currency);
    if (!newMerchant.trim() || parsed === null || parsed <= 0 || !newAccountId) {
      setError("Enter a valid merchant, account, and positive amount");
      return;
    }
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: newAccountId,
        category_id: newCategoryId || null,
        merchant: newMerchant.trim(),
        type: newType,
        amount: parsed,
        cadence: newCadence,
        next_due_date: newDueDate,
      }),
    });
    if (res.ok) {
      setNewMerchant("");
      setNewAmountInput("");
      setToast("Recurring commitment saved");
      await refreshRecurring();
      router.refresh();
    }
  }

  async function handleToggleRecurring(item: RecurringItem) {
    const res = await fetch(`/api/recurring/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: item.is_active !== 1 }),
    });
    if (res.ok) {
      await refreshRecurring();
      router.refresh();
    }
  }

  async function handleDeleteRecurring(id: string) {
    const res = await fetch(`/api/recurring/${id}`, { method: "DELETE" });
    if (res.ok) {
      setToast("Recurring item removed");
      await refreshRecurring();
      router.refresh();
    }
  }

  const runwayDisplay =
    forecast.summary.runwayMonths === null
      ? "Sustainable"
      : `${forecast.summary.runwayMonths} mo`;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Projected ending balance ({horizonMonths}M)</p>
          <p
            data-testid="forecast-ending-balance"
            className={`mt-1.5 text-lg font-semibold tabular-nums ${
              forecast.summary.endingBalance < safetyThreshold ? "text-crimson" : "text-jade"
            }`}
          >
            {formatMoney(forecast.summary.endingBalance, currency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle tabular-nums">
            Baseline: {formatMoney(forecast.baselineSummary.endingBalance, currency)}
          </p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Safe to spend monthly</p>
          <p
            data-testid="forecast-safe-to-spend"
            className="mt-1.5 text-lg font-semibold text-ink tabular-nums"
          >
            {formatMoney(forecast.summary.safeToSpendMonthly, currency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle tabular-nums">
            Daily allowance: {formatMoney(forecast.summary.safeToSpendDaily, currency)}
          </p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Runway & threshold status</p>
          <p data-testid="forecast-runway" className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {runwayDisplay}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle tabular-nums">
            {forecast.summary.breachDate
              ? `Breaches safety floor on ${forecast.summary.breachDate}`
              : `Stays above ${formatMoney(safetyThreshold, currency)}`}
          </p>
        </div>

        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Monthly burn rate</p>
          <p className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {formatMoney(forecast.summary.monthlyBurnRate, currency)}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle tabular-nums">
            Discretionary baseline: {formatMoney(forecast.discretionaryMonthlyBaseline, currency)}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-lg border border-ledger-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Cashflow projection curve</h2>
              <p className="text-xs text-ink-muted">
                Excludes active recurring merchants from historical discretionary averages to avoid double-counting.
              </p>
            </div>
            <div className="flex rounded-md border border-ledger-border bg-ledger-row p-0.5">
              {([3, 6, 12] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizonMonths(h)}
                  className={`rounded px-3 py-1 text-xs font-medium tabular-nums transition-colors ${
                    horizonMonths === h
                      ? "bg-surface text-ink border border-ledger-border"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {h}M
                </button>
              ))}
            </div>
          </div>

          <CashflowForecastChart
            baseline={forecast.baseline}
            scenario={forecast.scenario}
            safetyThreshold={safetyThreshold}
            currency={currency}
          />
        </section>

        <section className="rounded-lg border border-ledger-border bg-surface p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">What-if scenario levers</h2>
            <button
              type="button"
              onClick={() => {
                setMonthlyIncomeDeltaRaw(0);
                setDiscretionaryCutPercent(0);
                setOneTimeExpenses([]);
              }}
              className="text-xs font-medium text-jade hover:underline"
            >
              Reset scenario
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="income-delta-slider" className="font-medium text-ink">
                Monthly income change
              </label>
              <span className="font-medium text-jade tabular-nums">
                {formatMoney(monthlyIncomeDeltaRaw, currency, { signed: true })}
              </span>
            </div>
            <input
              id="income-delta-slider"
              type="range"
              min={-incomeSliderMax}
              max={incomeSliderMax}
              step={incomeSliderStep}
              value={monthlyIncomeDeltaRaw}
              onChange={(e) => setMonthlyIncomeDeltaRaw(Number(e.target.value))}
              className="w-full accent-jade"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="discretionary-cut-slider" className="font-medium text-ink">
                Discretionary spend cut
              </label>
              <span className="font-medium text-ink tabular-nums">
                {discretionaryCutPercent}%
              </span>
            </div>
            <input
              id="discretionary-cut-slider"
              type="range"
              min={0}
              max={60}
              step={5}
              value={discretionaryCutPercent}
              onChange={(e) => setDiscretionaryCutPercent(Number(e.target.value))}
              className="w-full accent-jade"
            />
          </div>

          <div className="border-t border-ledger-border pt-4 space-y-3">
            <p className="text-xs font-medium text-ink">Planned one-time expenses</p>
            <form onSubmit={handleAddOneTimeExpense} className="space-y-2">
              <Input
                placeholder="Laptop upgrade, annual trip..."
                aria-label="Planned expense label"
                value={expenseLabel}
                onChange={(e) => setExpenseLabel(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder={currency === "IDR" ? "5000000" : "500.00"}
                  aria-label="Planned expense amount"
                  value={expenseAmountInput}
                  onChange={(e) => setExpenseAmountInput(e.target.value)}
                  className="tabular-nums"
                />
                <Select
                  aria-label="Planned expense month offset"
                  value={expenseMonthOffset}
                  onChange={(e) => setExpenseMonthOffset(e.target.value)}
                >
                  {Array.from({ length: horizonMonths }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={String(m)}>
                      Month +{m}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit" variant="secondary" size="sm" className="w-full">
                <Plus className="h-3.5 w-3.5" />
                Add planned expense
              </Button>
            </form>

            {oneTimeExpenses.length > 0 ? (
              <ul className="divide-y divide-ledger-border text-xs">
                {oneTimeExpenses.map((exp, index) => (
                  <li key={exp.id ?? index} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-medium text-ink">{exp.label}</span>
                      <span className="ml-2 text-ink-muted tabular-nums">
                        Month +{exp.monthOffset}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="text-crimson">{formatMoney(exp.amount, currency)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setOneTimeExpenses((prev) => prev.filter((_, i) => i !== index))
                        }
                        aria-label={`Remove ${exp.label}`}
                        className="text-ink-muted hover:text-crimson"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      </div>

      {suggestions.length > 0 ? (
        <section className="rounded-lg border border-jade/30 bg-jade-soft p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-jade" />
            <h2 className="text-sm font-semibold text-ink">Detected recurring patterns</h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Consistent repeating transactions found in your ledger that are not yet tracked as recurring commitments.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {suggestions.map((s) => (
              <div
                key={`${s.normalizedMerchant}-${s.type}`}
                className="flex items-center justify-between gap-3 rounded-md border border-ledger-border bg-surface p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink">{s.merchant}</span>
                    <Badge tone="jade">{Math.round(s.confidence * 100)}% match</Badge>
                  </div>
                  <p className="mt-1 text-ink-muted tabular-nums">
                    {s.cadence} ({s.occurrenceCount} occurrences), next due {s.nextDueDate}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMoney(s.averageAmount, currency)}
                  </span>
                  <Button size="sm" onClick={() => handleConfirmSuggestion(s)}>
                    Add to recurring
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-ledger-border bg-surface p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Confirmed recurring commitments</h2>
          <p className="text-xs text-ink-muted">
            Active commitments drive fixed monthly inflows and bills in the forecast curve.
          </p>
        </div>

        <form onSubmit={handleAddRecurring} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            label="Merchant"
            value={newMerchant}
            onChange={(e) => setNewMerchant(e.target.value)}
            placeholder="Cloud hosting"
          />
          <Select
            label="Type"
            value={newType}
            onChange={(e) => setNewType(e.target.value as "income" | "expense")}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
          <Input
            label={`Amount (${currency})`}
            value={newAmountInput}
            onChange={(e) => setNewAmountInput(e.target.value)}
            placeholder="250000"
            className="tabular-nums"
          />
          <Select
            label="Cadence"
            value={newCadence}
            onChange={(e) => setNewCadence(e.target.value as RecurringCadence)}
          >
            <option value="weekly">Weekly</option>
            <option value="biweekly">Biweekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </Select>
          <Select label="Account" value={newAccountId} onChange={(e) => setNewAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <div className="flex items-end gap-2">
            <Input
              label="Next due"
              type="date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="tabular-nums"
            />
            <Button type="submit" size="md">
              Add
            </Button>
          </div>
        </form>

        {categories.length > 0 ? (
          <div className="max-w-xs">
            <Select
              label="Category (optional)"
              value={newCategoryId}
              onChange={(e) => setNewCategoryId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {categories
                .filter((c) => c.kind === newType)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </div>
        ) : null}

        {error ? (
          <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
            {error}
          </p>
        ) : null}

        <div className="overflow-x-auto border-t border-ledger-border pt-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ledger-border text-ink-muted">
                <th className="py-2 pr-3 font-medium">Merchant</th>
                <th className="py-2 pr-3 font-medium">Account</th>
                <th className="py-2 pr-3 font-medium">Cadence</th>
                <th className="py-2 pr-3 font-medium">Next due</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 text-right font-medium">Amount</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ledger-border">
              {recurringItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 pr-3 font-medium text-ink">{item.merchant}</td>
                  <td className="py-2.5 pr-3 text-ink-muted">{item.account_name ?? "—"}</td>
                  <td className="py-2.5 pr-3 capitalize text-ink-muted">{item.cadence}</td>
                  <td className="py-2.5 pr-3 text-ink-muted tabular-nums">{item.next_due_date}</td>
                  <td className="py-2.5 pr-3">
                    <button type="button" onClick={() => handleToggleRecurring(item)}>
                      <Badge tone={item.is_active === 1 ? "jade" : "neutral"}>
                        {item.is_active === 1 ? "Active" : "Paused"}
                      </Badge>
                    </button>
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-medium tabular-nums ${
                      item.type === "income" ? "text-jade" : "text-ink"
                    }`}
                  >
                    {formatMoney(item.type === "income" ? item.amount : -item.amount, currency, {
                      signed: true,
                    })}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteRecurring(item.id)}
                      aria-label={`Remove ${item.merchant}`}
                      className="rounded p-1 text-ink-muted hover:bg-crimson-soft hover:text-crimson"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
