"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { TransactionModal } from "@/components/transactions/TransactionModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/domain/money";
import type { PaginatedTransactions } from "@/lib/services/transactions";
import type {
  AccountWithBalance,
  Category,
  CurrencyCode,
  TransactionWithRelations,
} from "@/types/models";

export interface TransactionsClientProps {
  initialData: PaginatedTransactions;
  accounts: AccountWithBalance[];
  categories: Category[];
  currency: CurrencyCode;
}

export function TransactionsClient({
  initialData,
  accounts,
  categories,
  currency,
}: TransactionsClientProps) {
  const router = useRouter();
  const [data, setData] = useState<PaginatedTransactions>(initialData);
  const [search, setSearch] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [txType, setTxType] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionWithRelations | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function fetchLedger(page = 1) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "25");
      if (search.trim()) params.set("search", search.trim());
      if (accountId) params.set("accountId", accountId);
      if (categoryId) params.set("categoryId", categoryId);
      if (txType) params.set("type", txType);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/transactions?${params.toString()}`);
      if (res.ok) {
        const next = (await res.json()) as PaginatedTransactions;
        setData(next);
        setSelectedIds(new Set());
      }
    } finally {
      setLoading(false);
    }
  }

  function toggleSelectAll() {
    if (selectedIds.size === data.items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.items.map((item) => item.id)));
    }
  }

  function toggleRow(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  }

  async function handleDeleteOne(id: string) {
    const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
    if (res.ok) {
      setToast("Transaction deleted");
      await fetchLedger(data.page);
      router.refresh();
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    const res = await fetch("/api/transactions/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", ids: Array.from(selectedIds) }),
    });
    if (res.ok) {
      setToast(`Deleted ${selectedIds.size} selected transactions`);
      await fetchLedger(1);
      router.refresh();
    }
  }

  async function handleBulkRecategorize() {
    if (selectedIds.size === 0) return;
    const res = await fetch("/api/transactions/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "recategorize",
        ids: Array.from(selectedIds),
        category_id: bulkCategoryId || null,
      }),
    });
    if (res.ok) {
      setToast("Updated categories for selected transactions");
      await fetchLedger(data.page);
      router.refresh();
    }
  }

  function buildExportUrl(): string {
    const params = new URLSearchParams({ format: "csv" });
    if (search.trim()) params.set("search", search.trim());
    if (accountId) params.set("accountId", accountId);
    if (categoryId) params.set("categoryId", categoryId);
    if (txType) params.set("type", txType);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    return `/api/reports/export?${params.toString()}`;
  }

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-ledger-border bg-surface p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            label="Search merchant or notes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Kopi, Superindo..."
          />
          <Select label="Account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            <option value="uncategorized">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select label="Type" value={txType} onChange={(e) => setTxType(e.target.value)}>
            <option value="">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="transfer">Transfer</option>
          </Select>
          <Input
            label="From date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="tabular-nums"
          />
          <Input
            label="To date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="tabular-nums"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ledger-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => fetchLedger(1)} disabled={loading}>
              {loading ? "Filtering..." : "Apply filters"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch("");
                setAccountId("");
                setCategoryId("");
                setTxType("");
                setFromDate("");
                setToDate("");
                setTimeout(() => fetchLedger(1), 0);
              }}
            >
              Reset
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildExportUrl()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-ledger-border bg-surface px-3 text-xs font-medium text-ink hover:bg-ledger-row"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <Button
              size="sm"
              onClick={() => {
                setEditingTx(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Add transaction
            </Button>
          </div>
        </div>
      </section>

      {selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-jade/30 bg-jade-soft px-4 py-3 text-xs">
          <span className="font-medium text-ink tabular-nums">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Bulk category target"
              value={bulkCategoryId}
              onChange={(e) => setBulkCategoryId(e.target.value)}
              className="h-8 rounded border border-ledger-border bg-surface px-2 text-xs text-ink"
            >
              <option value="">Uncategorized</option>
              {categories
                .filter((c) => c.kind !== "transfer")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <Button size="sm" variant="secondary" onClick={handleBulkRecategorize}>
              Assign category
            </Button>
            <Button size="sm" variant="danger" onClick={handleBulkDelete}>
              Delete selected
            </Button>
          </div>
        </div>
      ) : null}

      {data.items.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="Try broadening your date or keyword filters, or record a new ledger entry."
          action={
            <Button
              onClick={() => {
                setEditingTx(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add transaction
            </Button>
          }
        />
      ) : (
        <section className="overflow-hidden rounded-lg border border-ledger-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ledger-border bg-ledger-row text-ink-muted">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all rows"
                      checked={data.items.length > 0 && selectedIds.size === data.items.length}
                      onChange={toggleSelectAll}
                      className="rounded border-ledger-border text-jade focus:ring-jade"
                    />
                  </th>
                  <th className="px-3 py-3 font-medium">Date</th>
                  <th className="px-3 py-3 font-medium">Merchant</th>
                  <th className="px-3 py-3 font-medium">Account</th>
                  <th className="px-3 py-3 font-medium">Category</th>
                  <th className="px-3 py-3 font-medium">Type</th>
                  <th className="px-3 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ledger-border">
                {data.items.map((tx) => (
                  <tr key={tx.id} className="hover:bg-ledger-row">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${tx.merchant}`}
                        checked={selectedIds.has(tx.id)}
                        onChange={() => toggleRow(tx.id)}
                        className="rounded border-ledger-border text-jade focus:ring-jade"
                      />
                    </td>
                    <td className="px-3 py-3 text-ink-muted tabular-nums whitespace-nowrap">
                      {tx.occurred_at}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-ink">{tx.merchant}</p>
                      {tx.notes ? <p className="text-[11px] text-ink-muted">{tx.notes}</p> : null}
                    </td>
                    <td className="px-3 py-3 text-ink-muted whitespace-nowrap">
                      {tx.account_name}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {tx.category_name ? (
                        <span className="inline-flex items-center gap-1.5 text-ink">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: tx.category_color ?? "#556861" }}
                          />
                          {tx.category_name}
                        </span>
                      ) : (
                        <span className="text-ink-subtle">Uncategorized</span>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge
                        tone={
                          tx.type === "income"
                            ? "jade"
                            : tx.type === "transfer"
                              ? "neutral"
                              : "amber"
                        }
                      >
                        {tx.type === "income"
                          ? "Income"
                          : tx.type === "transfer"
                            ? "Transfer"
                            : "Expense"}
                      </Badge>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-medium tabular-nums whitespace-nowrap ${
                        tx.type === "transfer"
                          ? "text-ink-muted"
                          : tx.signed_amount >= 0
                            ? "text-jade"
                            : "text-ink"
                      }`}
                    >
                      {formatMoney(tx.signed_amount, currency, { signed: true })}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(tx);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${tx.merchant}`}
                          className="rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOne(tx.id)}
                          aria-label={`Delete ${tx.merchant}`}
                          className="rounded p-1.5 text-ink-muted hover:bg-crimson-soft hover:text-crimson"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-ledger-border px-4 py-3 text-xs text-ink-muted tabular-nums">
            <span>
              Page {data.page} of {data.totalPages} ({data.total} entries)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={data.page <= 1 || loading}
                onClick={() => fetchLedger(data.page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={data.page >= data.totalPages || loading}
                onClick={() => fetchLedger(data.page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </section>
      )}

      <TransactionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        accounts={accounts}
        categories={categories}
        currency={currency}
        initialTransaction={editingTx}
        onSaved={() => {
          setToast(editingTx ? "Transaction updated" : "Transaction recorded");
          fetchLedger(data.page);
          router.refresh();
        }}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
