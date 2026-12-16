"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Play, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import type {
  CategorizationRule,
  Category,
  RuleMatchField,
  RuleMatchType,
} from "@/types/models";

export interface RulesClientProps {
  initialRules: CategorizationRule[];
  categories: Category[];
}

export function RulesClient({ initialRules, categories }: RulesClientProps) {
  const router = useRouter();
  const [rules, setRules] = useState<CategorizationRule[]>(initialRules);

  const [name, setName] = useState("");
  const [priority, setPriority] = useState("25");
  const [matchField, setMatchField] = useState<RuleMatchField>("merchant");
  const [matchType, setMatchType] = useState<RuleMatchType>("contains");
  const [pattern, setPattern] = useState("");
  const [txType, setTxType] = useState<"" | "income" | "expense">("expense");
  const [categoryId, setCategoryId] = useState(
    categories.find((c) => c.kind === "expense")?.id ?? categories[0]?.id ?? ""
  );

  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [dryRunMatches, setDryRunMatches] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshRules() {
    const res = await fetch("/api/rules");
    if (res.ok) {
      const data = (await res.json()) as { rules: CategorizationRule[] };
      setRules(data.rules);
    }
  }

  async function handlePreviewRule() {
    setError(null);
    if (!pattern.trim()) {
      setError("Enter a match pattern to test");
      return;
    }
    const res = await fetch("/api/rules/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        match_field: matchField,
        match_type: matchType,
        pattern: pattern.trim(),
        tx_type: txType || null,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { matchCount?: number; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Unable to preview rule");
      return;
    }
    setPreviewCount(data.matchCount ?? 0);
  }

  async function handleSaveRule(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          priority: Number(priority) || 100,
          match_field: matchField,
          match_type: matchType,
          pattern: pattern.trim(),
          tx_type: txType || null,
          category_id: categoryId,
          is_active: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to save rule");
        return;
      }
      setName("");
      setPattern("");
      setPreviewCount(null);
      setToast("Categorization rule saved");
      await refreshRules();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(rule: CategorizationRule) {
    const res = await fetch(`/api/rules/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: rule.is_active !== 1 }),
    });
    if (res.ok) {
      await refreshRules();
    }
  }

  async function handleDelete(ruleId: string) {
    const res = await fetch(`/api/rules/${ruleId}`, { method: "DELETE" });
    if (res.ok) {
      setToast("Rule deleted");
      await refreshRules();
      router.refresh();
    }
  }

  async function handleDryRunApply() {
    setBusy(true);
    try {
      const res = await fetch("/api/rules/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "uncategorized", dryRun: true }),
      });
      const data = (await res.json()) as { updatedCount: number };
      setDryRunMatches(data.updatedCount);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmApply() {
    setBusy(true);
    try {
      const res = await fetch("/api/rules/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "uncategorized", dryRun: false }),
      });
      const data = (await res.json()) as { updatedCount: number };
      setDryRunMatches(null);
      setToast(`Categorized ${data.updatedCount} transactions`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-ledger-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Create categorization rule</h2>
            <p className="text-xs text-ink-muted">
              Rules run in ascending priority order during CSV imports and bulk categorization.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleDryRunApply} disabled={busy}>
              <Play className="h-3.5 w-3.5" />
              Apply rules to uncategorized
            </Button>
          </div>
        </div>

        {dryRunMatches !== null ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber/30 bg-amber-soft px-4 py-3 text-xs">
            <span className="font-medium text-ink tabular-nums">
              Dry run found {dryRunMatches} uncategorized transactions matching active rules.
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDryRunMatches(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleConfirmApply} disabled={busy || dryRunMatches === 0}>
                Confirm apply
              </Button>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSaveRule} className="mt-4 space-y-4 border-t border-ledger-border pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Rule name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Coffee shops"
              required
            />
            <Input
              label="Priority"
              type="number"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="tabular-nums"
            />
            <Select
              label="Match field"
              value={matchField}
              onChange={(e) => setMatchField(e.target.value as RuleMatchField)}
            >
              <option value="merchant">Merchant</option>
              <option value="notes">Notes</option>
              <option value="any">Merchant or notes</option>
            </Select>
            <Select
              label="Match type"
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as RuleMatchType)}
            >
              <option value="contains">Contains</option>
              <option value="starts_with">Starts with</option>
              <option value="regex">Regular expression</option>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Pattern"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="kopi|starbucks"
              required
            />
            <Select
              label="Transaction type"
              value={txType}
              onChange={(e) => setTxType(e.target.value as "" | "income" | "expense")}
            >
              <option value="">Any non-transfer</option>
              <option value="expense">Expense only</option>
              <option value="income">Income only</option>
            </Select>
            <Select
              label="Target category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {categories
                .filter((c) => c.kind !== "transfer")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </div>

          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button variant="secondary" size="sm" onClick={handlePreviewRule}>
                Test rule
              </Button>
              {previewCount !== null ? (
                <span className="text-xs font-medium text-jade tabular-nums">
                  Matches {previewCount} existing transactions
                </span>
              ) : null}
            </div>
            <Button type="submit" disabled={busy}>
              <Plus className="h-4 w-4" />
              Save rule
            </Button>
          </div>
        </form>
      </section>

      {rules.length === 0 ? (
        <EmptyState
          title="No rules defined"
          description="Add a rule above to automatically assign categories during statement imports."
        />
      ) : (
        <section className="overflow-hidden rounded-lg border border-ledger-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ledger-border bg-ledger-row text-ink-muted">
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium">Rule name</th>
                  <th className="px-4 py-3 font-medium">Condition</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ledger-border">
                {rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-ledger-row">
                    <td className="px-4 py-3 font-mono text-ink-muted tabular-nums">
                      {rule.priority}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">{rule.name}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">
                      {rule.match_field} {rule.match_type} &quot;{rule.pattern}&quot;
                    </td>
                    <td className="px-4 py-3 text-ink">{rule.category_name ?? "Category"}</td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => handleToggle(rule)}>
                        <Badge tone={rule.is_active === 1 ? "jade" : "neutral"}>
                          {rule.is_active === 1 ? "Active" : "Paused"}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(rule.id)}
                        aria-label={`Delete rule ${rule.name}`}
                        className="rounded p-1.5 text-ink-muted hover:bg-crimson-soft hover:text-crimson"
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
      )}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
