"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { minorToMajorString, parseMoneyInput } from "@/lib/domain/money";
import type {
  AccountWithBalance,
  Category,
  CurrencyCode,
  TransactionType,
  TransactionWithRelations,
} from "@/types/models";

export interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountWithBalance[];
  categories: Category[];
  currency: CurrencyCode;
  initialTransaction?: TransactionWithRelations | null;
  onSaved: () => void;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function TransactionModal({
  open,
  onClose,
  accounts,
  categories,
  currency,
  initialTransaction = null,
  onSaved,
}: TransactionModalProps) {
  const isEditing = Boolean(initialTransaction);
  const isEditingTransfer = initialTransaction?.type === "transfer";

  const [txType, setTxType] = useState<TransactionType>("expense");
  const [accountId, setAccountId] = useState<string>("");
  const [toAccountId, setToAccountId] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [occurredAt, setOccurredAt] = useState<string>(todayIso());
  const [merchant, setMerchant] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialTransaction) {
      setTxType(initialTransaction.type);
      setAccountId(initialTransaction.account_id);
      setToAccountId("");
      setCategoryId(initialTransaction.category_id ?? "");
      setAmountInput(minorToMajorString(initialTransaction.amount, currency));
      setOccurredAt(initialTransaction.occurred_at);
      setMerchant(initialTransaction.merchant);
      setNotes(initialTransaction.notes);
    } else {
      setTxType("expense");
      setAccountId(accounts[0]?.id ?? "");
      setToAccountId(accounts[1]?.id ?? "");
      setCategoryId("");
      setAmountInput("");
      setOccurredAt(todayIso());
      setMerchant("");
      setNotes("");
    }
  }, [open, initialTransaction, accounts, currency]);

  const filteredCategories = categories.filter((c) => c.kind === txType);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsedAmount = parseMoneyInput(amountInput, currency);
    if (parsedAmount === null || parsedAmount <= 0) {
      setError("Enter a valid positive amount");
      return;
    }

    if (!accountId) {
      setError("Select an account");
      return;
    }

    if (txType === "transfer" && !isEditing) {
      if (!toAccountId) {
        setError("Select a destination account for the transfer");
        return;
      }
      if (toAccountId === accountId) {
        setError("Source and destination accounts must be different");
        return;
      }
    }

    if (!merchant.trim()) {
      setError("Enter a merchant or description");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isEditing
        ? `/api/transactions/${initialTransaction!.id}`
        : "/api/transactions";
      const method = isEditing ? "PATCH" : "POST";

      const payload = isEditing
        ? isEditingTransfer
          ? {
              amount: parsedAmount,
              occurred_at: occurredAt,
              merchant: merchant.trim(),
              notes: notes.trim(),
            }
          : {
              account_id: accountId,
              category_id: categoryId || null,
              type: txType === "transfer" ? "expense" : txType,
              amount: parsedAmount,
              occurred_at: occurredAt,
              merchant: merchant.trim(),
              notes: notes.trim(),
            }
        : {
            account_id: accountId,
            to_account_id: txType === "transfer" ? toAccountId : null,
            category_id: categoryId || null,
            type: txType,
            amount: parsedAmount,
            occurred_at: occurredAt,
            merchant: merchant.trim(),
            notes: notes.trim(),
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to save transaction");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving transaction");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit transaction" : "Add transaction"}
      description={
        isEditingTransfer
          ? "Updates both linked legs of this account transfer."
          : "Record an inflow, expense, or paired account transfer."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isEditingTransfer ? (
          <div className="grid grid-cols-3 gap-2 rounded-md border border-ledger-border bg-ledger-row p-1">
            {(["expense", "income", "transfer"] as TransactionType[])
              .filter((t) => !(isEditing && t === "transfer"))
              .map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setTxType(kind);
                    setCategoryId("");
                  }}
                  className={`rounded px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    txType === kind
                      ? "bg-surface text-ink shadow-sm border border-ledger-border"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {kind}
                </button>
              ))}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label={txType === "transfer" ? "From account" : "Account"}
            value={accountId}
            disabled={isEditingTransfer}
            onChange={(e) => setAccountId(e.target.value)}
          >
            <option value="">Select account</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </Select>

          {txType === "transfer" && !isEditing ? (
            <Select
              label="To account"
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
            >
              <option value="">Select destination account</option>
              {accounts
                .filter((acc) => acc.id !== accountId)
                .map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
            </Select>
          ) : (
            <Select
              label="Category"
              value={categoryId}
              disabled={isEditingTransfer}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label={`Amount (${currency})`}
            name="amount"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder={currency === "IDR" ? "150000" : "45.00"}
            className="tabular-nums"
          />
          <Input
            label="Date"
            name="occurred_at"
            type="date"
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            className="tabular-nums"
          />
        </div>

        <Input
          label="Merchant or description"
          name="merchant"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          placeholder={
            txType === "transfer"
              ? "Savings transfer"
              : txType === "income"
                ? "Client retainer"
                : "Superindo Supermarket"
          }
        />

        <Input
          label="Notes"
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional memo"
        />

        {error ? (
          <p role="alert" className="rounded-md border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-ledger-border pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving..." : isEditing ? "Save changes" : "Save transaction"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
