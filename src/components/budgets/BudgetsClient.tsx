"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { BudgetCard } from "@/components/budgets/BudgetCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import { formatMoney, minorToMajorString, parseMoneyInput } from "@/lib/domain/money";
import type { BudgetsSummary } from "@/lib/services/budgets";
import type { Category, CurrencyCode, EvaluatedBudget } from "@/types/models";

export interface BudgetsClientProps {
  initialSummary: BudgetsSummary;
  categories: Category[];
  currency: CurrencyCode;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function BudgetsClient({
  initialSummary,
  categories,
  currency,
}: BudgetsClientProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<BudgetsSummary>(initialSummary);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string>("");
  const [limitInput, setLimitInput] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const expenseCategories = categories.filter((c) => c.kind === "expense");

  async function loadMonth(month: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/budgets?month=${encodeURIComponent(month)}`);
      if (res.ok) {
        const data = (await res.json()) as BudgetsSummary;
        setSummary(data);
      }
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal(existing?: EvaluatedBudget) {
    setError(null);
    if (existing) {
      setCategoryId(existing.category_id);
      setLimitInput(minorToMajorString(existing.limit_amount, currency));
    } else {
      setCategoryId(expenseCategories[0]?.id ?? "");
      setLimitInput("");
    }
    setModalOpen(true);
  }

  async function handleSaveBudget(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = parseMoneyInput(limitInput, currency);
    if (parsed === null || parsed <= 0) {
      setError("Enter a valid positive budget limit");
      return;
    }

    const res = await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category_id: categoryId,
        month: summary.month,
        limit_amount: parsed,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Unable to save budget");
      return;
    }

    setModalOpen(false);
    setToast("Budget limit saved");
    await loadMonth(summary.month);
    router.refresh();
  }

  async function handleDelete(budgetId: string) {
    const res = await fetch(`/api/budgets/${budgetId}`, { method: "DELETE" });
    if (res.ok) {
      setToast("Budget removed");
      await loadMonth(summary.month);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ledger-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadMonth(shiftMonth(summary.month, -1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-ink tabular-nums">
            {formatMonthTitle(summary.month)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadMonth(shiftMonth(summary.month, 1))}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <Button onClick={() => openCreateModal()}>
          <Plus className="h-4 w-4" />
          Create budget
        </Button>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total budgeted</p>
          <p className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {formatMoney(summary.totalBudgeted, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Spent so far</p>
          <p className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {formatMoney(summary.totalSpent, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Remaining</p>
          <p
            className={`mt-1.5 text-lg font-semibold tabular-nums ${
              summary.totalRemaining < 0 ? "text-crimson" : "text-jade"
            }`}
          >
            {formatMoney(summary.totalRemaining, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-ledger-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Projected month total</p>
          <p className="mt-1.5 text-lg font-semibold text-ink tabular-nums">
            {formatMoney(summary.totalProjected, currency)}
          </p>
        </div>
      </section>

      {loading ? (
        <p className="text-xs text-ink-muted">Refreshing month budgets...</p>
      ) : null}

      {summary.budgets.length === 0 ? (
        <EmptyState
          title="No budgets for this month"
          description="Set monthly spending caps per expense category to monitor daily pace and projected end-of-month burn."
          action={
            <Button onClick={() => openCreateModal()}>
              <Plus className="h-4 w-4" />
              Create budget
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {summary.budgets.map((budget) => (
            <BudgetCard
              key={budget.id}
              budget={budget}
              currency={currency}
              onEdit={(b) => openCreateModal(b)}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Set budget for ${formatMonthTitle(summary.month)}`}
      >
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <Select
            label="Expense category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Input
            label={`Monthly limit (${currency})`}
            value={limitInput}
            onChange={(e) => setLimitInput(e.target.value)}
            placeholder={currency === "IDR" ? "2000000" : "500.00"}
            className="tabular-nums"
          />

          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-ledger-border pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save budget</Button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
