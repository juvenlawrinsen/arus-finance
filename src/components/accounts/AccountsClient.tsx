"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import { formatMoney, minorToMajorString, parseMoneyInput } from "@/lib/domain/money";
import type { AccountType, AccountWithBalance, CurrencyCode, User } from "@/types/models";

export interface AccountsClientProps {
  initialAccounts: AccountWithBalance[];
  user: User;
}

export function AccountsClient({ initialAccounts, user }: AccountsClientProps) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountWithBalance[]>(initialAccounts);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountWithBalance | null>(null);

  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<AccountType>("checking");
  const [openingInput, setOpeningInput] = useState("0");
  const [isLiquid, setIsLiquid] = useState(true);

  const [workspaceName, setWorkspaceName] = useState(user.name);
  const [currency, setCurrency] = useState<CurrencyCode>(user.currency);
  const [thresholdInput, setThresholdInput] = useState(
    minorToMajorString(user.safety_threshold, user.currency)
  );

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  async function refreshAccounts() {
    const res = await fetch("/api/accounts?includeArchived=true");
    if (res.ok) {
      const data = (await res.json()) as { accounts: AccountWithBalance[] };
      setAccounts(data.accounts);
    }
  }

  function openAccountModal(account?: AccountWithBalance) {
    setError(null);
    if (account) {
      setEditing(account);
      setAccName(account.name);
      setAccType(account.type);
      setOpeningInput(minorToMajorString(account.opening_balance, currency));
      setIsLiquid(account.is_liquid === 1);
    } else {
      setEditing(null);
      setAccName("");
      setAccType("checking");
      setOpeningInput("0");
      setIsLiquid(true);
    }
    setModalOpen(true);
  }

  async function handleSaveAccount(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsedOpening = parseMoneyInput(openingInput, currency);
    if (parsedOpening === null) {
      setError("Enter a valid opening balance");
      return;
    }

    const endpoint = editing ? `/api/accounts/${editing.id}` : "/api/accounts";
    const method = editing ? "PATCH" : "POST";
    const res = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: accName.trim(),
        type: accType,
        opening_balance: parsedOpening,
        is_liquid: isLiquid,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Unable to save account");
      return;
    }

    setModalOpen(false);
    setToast(editing ? "Account updated" : "Account created");
    await refreshAccounts();
    router.refresh();
  }

  async function handleArchiveToggle(account: AccountWithBalance) {
    const res = await fetch(`/api/accounts/${account.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_archived: account.is_archived !== 1 }),
    });
    if (res.ok) {
      setToast(account.is_archived === 1 ? "Account restored" : "Account archived");
      await refreshAccounts();
      router.refresh();
    }
  }

  async function handleDeleteAccount(id: string) {
    const res = await fetch(`/api/accounts/${id}`, { method: "DELETE" });
    if (res.ok) {
      setToast("Account deleted");
      await refreshAccounts();
      router.refresh();
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    setSavingSettings(true);
    setError(null);
    try {
      const parsedThreshold = parseMoneyInput(thresholdInput, currency);
      if (parsedThreshold === null || parsedThreshold < 0) {
        setError("Safety threshold must be zero or positive");
        return;
      }

      const res = await fetch("/api/auth/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: workspaceName.trim(),
          currency,
          safety_threshold: parsedThreshold,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to update settings");
        return;
      }
      setToast("Workspace settings saved");
      router.refresh();
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-ledger-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Account portfolio</h2>
            <p className="text-xs text-ink-muted">
              Balances are derived in real time from opening balance plus all ledger movements.
            </p>
          </div>
          <Button onClick={() => openAccountModal()}>
            <Plus className="h-4 w-4" />
            Add account
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ledger-border text-ink-muted">
                <th className="py-2.5 pr-3 font-medium">Account</th>
                <th className="py-2.5 pr-3 font-medium">Type</th>
                <th className="py-2.5 pr-3 font-medium">Liquidity</th>
                <th className="py-2.5 pr-3 text-right font-medium">Transactions</th>
                <th className="py-2.5 pr-3 text-right font-medium">Current balance</th>
                <th className="py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ledger-border">
              {accounts.map((acc) => (
                <tr key={acc.id} className={acc.is_archived === 1 ? "opacity-60" : ""}>
                  <td className="py-3 pr-3 font-medium text-ink">
                    {acc.name}
                    {acc.is_archived === 1 ? (
                      <Badge tone="neutral" className="ml-2">
                        Archived
                      </Badge>
                    ) : null}
                  </td>
                  <td className="py-3 pr-3 capitalize text-ink-muted">{acc.type}</td>
                  <td className="py-3 pr-3">
                    <Badge tone={acc.is_liquid === 1 ? "jade" : "neutral"}>
                      {acc.is_liquid === 1 ? "Liquid" : "Non-liquid"}
                    </Badge>
                  </td>
                  <td className="py-3 pr-3 text-right text-ink-muted tabular-nums">
                    {acc.transaction_count}
                  </td>
                  <td
                    className={`py-3 pr-3 text-right font-semibold tabular-nums ${
                      acc.current_balance < 0 ? "text-crimson" : "text-ink"
                    }`}
                  >
                    {formatMoney(acc.current_balance, currency)}
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openAccountModal(acc)}
                        aria-label={`Edit ${acc.name}`}
                        className="rounded p-1.5 text-ink-muted hover:bg-ledger-row hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveToggle(acc)}
                        aria-label={`Archive ${acc.name}`}
                        className="rounded p-1.5 text-ink-muted hover:bg-ledger-row hover:text-ink"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAccount(acc.id)}
                        aria-label={`Delete ${acc.name}`}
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
      </section>

      <section className="rounded-lg border border-ledger-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Workspace settings</h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          Configure display currency and your minimum liquid cash safety threshold for forecasts.
        </p>

        <form onSubmit={handleSaveSettings} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Workspace name"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            required
          />
          <Select
            label="Workspace currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          >
            <option value="IDR">Indonesian Rupiah (IDR)</option>
            <option value="USD">US Dollar (USD)</option>
            <option value="EUR">Euro (EUR)</option>
          </Select>
          <Input
            label={`Safety threshold (${currency})`}
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            className="tabular-nums"
          />

          {error ? (
            <p className="sm:col-span-3 rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="sm:col-span-3 flex justify-end border-t border-ledger-border pt-4">
            <Button type="submit" disabled={savingSettings}>
              {savingSettings ? "Saving..." : "Save settings"}
            </Button>
          </div>
        </form>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit account" : "Add account"}
      >
        <form onSubmit={handleSaveAccount} className="space-y-4">
          <Input
            label="Account name"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            placeholder="BCA Checking"
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Account type"
              value={accType}
              onChange={(e) => {
                const nextType = e.target.value as AccountType;
                setAccType(nextType);
                if (!editing) {
                  setIsLiquid(nextType !== "credit");
                }
              }}
            >
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
              <option value="ewallet">E-Wallet</option>
              <option value="credit">Credit card</option>
              <option value="investment">Investment</option>
            </Select>
            <Input
              label={`Opening balance (${currency})`}
              value={openingInput}
              onChange={(e) => setOpeningInput(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={isLiquid}
              onChange={(e) => setIsLiquid(e.target.checked)}
              className="rounded border-ledger-border text-jade focus:ring-jade"
            />
            Include in liquid cash balance & forecast runway
          </label>

          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-ledger-border pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editing ? "Save changes" : "Create account"}</Button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
