"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Toast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/domain/money";
import type { ImportPreviewResult } from "@/lib/services/imports";
import type { AccountWithBalance, CurrencyCode, ImportBatch } from "@/types/models";

export interface ImportWizardProps {
  accounts: AccountWithBalance[];
  initialBatches: ImportBatch[];
  currency: CurrencyCode;
}

export function ImportWizard({
  accounts,
  initialBatches,
  currency,
}: ImportWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [accountId, setAccountId] = useState<string>(accounts[0]?.id ?? "");
  const [filename, setFilename] = useState<string>("statement.csv");
  const [csvText, setCsvText] = useState<string>("");
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [batches, setBatches] = useState<ImportBatch[]>(initialBatches);
  const [commitResult, setCommitResult] = useState<{
    importedCount: number;
    skippedCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function runPreview(text: string, targetAccountId: string, customMapping?: ImportPreviewResult["mapping"]) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: targetAccountId,
          csv_text: text,
          mapping: customMapping,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as ImportPreviewResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to parse CSV file");
        return;
      }
      setPreview(data);
      setStep(2);
    } catch {
      setError("Network error while previewing CSV");
    } finally {
      setLoading(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      setCsvText(content);
    };
    reader.readAsText(file);
  }

  async function handleLoadSample() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/import/sample");
      const data = (await res.json()) as { filename: string; csv_text: string };
      if (!res.ok) {
        setError("Failed to load sample CSV");
        return;
      }
      setFilename(data.filename);
      setCsvText(data.csv_text);
      await runPreview(data.csv_text, accountId);
    } catch {
      setError("Unable to fetch sample bank statement");
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    const validRows = preview.rows
      .filter((r) => !r.error && !r.isDuplicate && r.occurred_at && r.type && r.amount)
      .map((r) => ({
        occurred_at: r.occurred_at!,
        merchant: r.merchant,
        type: r.type!,
        amount: r.amount!,
        category_id: r.category_id,
        notes: r.notes,
      }));

    if (validRows.length === 0) {
      setError("There are no new non-duplicate rows to import");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId,
          filename,
          total_rows: preview.totalRows,
          rows: validRows,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        batch?: ImportBatch;
        importedCount?: number;
        skippedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to import rows");
        return;
      }
      setCommitResult({
        importedCount: data.importedCount ?? 0,
        skippedCount: data.skippedCount ?? 0,
      });
      if (data.batch) {
        setBatches((prev) => [data.batch!, ...prev]);
      }
      setStep(3);
      setToast(`Imported ${data.importedCount ?? 0} transactions`);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  function updateColumn(field: keyof ImportPreviewResult["mapping"], rawIndex: string) {
    if (!preview) return;
    const nextMapping = {
      ...preview.mapping,
      [field]: rawIndex === "" ? null : Number(rawIndex),
    };
    runPreview(csvText, accountId, nextMapping);
  }

  return (
    <div className="space-y-6">
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { num: 1, title: "Upload statement" },
          { num: 2, title: "Map columns & review" },
          { num: 3, title: "Import complete" },
        ].map((item) => (
          <li
            key={item.num}
            className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
              step === item.num
                ? "border-jade bg-jade-soft text-ink"
                : step > item.num
                  ? "border-ledger-border bg-surface text-jade"
                  : "border-ledger-border bg-surface text-ink-muted"
            }`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                step >= item.num ? "bg-jade text-white" : "bg-ledger-row text-ink-muted"
              }`}
            >
              {item.num}
            </span>
            <span>{item.title}</span>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="rounded-lg border border-ledger-border bg-surface p-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select
              label="Target account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="csv-upload" className="text-xs font-medium text-ink">
                Statement CSV file
              </label>
              <input
                id="csv-upload"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="block w-full rounded-md border border-ledger-border bg-surface px-3 py-1.5 text-xs text-ink file:mr-3 file:rounded file:border-0 file:bg-ledger-row file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-ink"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="csv-paste" className="text-xs font-medium text-ink">
              Or paste raw CSV text
            </label>
            <textarea
              id="csv-paste"
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Date,Description,Amount,Notes&#10;2026-11-28,Indomaret,-75000,Groceries"
              className="w-full rounded-md border border-ledger-border bg-surface p-3 font-mono text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade"
            />
          </div>

          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ledger-border pt-4">
            <Button variant="secondary" onClick={handleLoadSample} disabled={loading || !accountId}>
              <FileSpreadsheet className="h-4 w-4" />
              Load sample bank CSV
            </Button>
            <Button
              onClick={() => runPreview(csvText, accountId)}
              disabled={loading || !csvText.trim() || !accountId}
            >
              <Upload className="h-4 w-4" />
              {loading ? "Analyzing..." : "Preview import"}
            </Button>
          </div>
        </section>
      ) : null}

      {step === 2 && preview ? (
        <section className="space-y-5">
          <div className="rounded-lg border border-ledger-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-ink">Column mapping</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Adjust any auto-detected columns before committing to the ledger.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(["date", "merchant", "amount", "debit", "credit", "notes"] as const).map((field) => (
                <Select
                  key={field}
                  label={field.charAt(0).toUpperCase() + field.slice(1)}
                  value={preview.mapping[field] === null ? "" : String(preview.mapping[field])}
                  onChange={(e) => updateColumn(field, e.target.value)}
                >
                  <option value="">Not mapped</option>
                  {preview.headers.map((header, idx) => (
                    <option key={`${header}-${idx}`} value={String(idx)}>
                      {header}
                    </option>
                  ))}
                </Select>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ledger-border bg-surface p-4 text-xs">
              <p className="text-ink-muted">Total rows parsed</p>
              <p className="mt-1 text-lg font-semibold text-ink tabular-nums">{preview.totalRows}</p>
            </div>
            <div className="rounded-lg border border-ledger-border bg-surface p-4 text-xs">
              <p className="text-ink-muted">Ready to import</p>
              <p className="mt-1 text-lg font-semibold text-jade tabular-nums">{preview.validRows}</p>
            </div>
            <div className="rounded-lg border border-ledger-border bg-surface p-4 text-xs">
              <p className="text-ink-muted">Duplicates skipped</p>
              <p className="mt-1 text-lg font-semibold text-amber tabular-nums">
                {preview.duplicateRows}
              </p>
            </div>
            <div className="rounded-lg border border-ledger-border bg-surface p-4 text-xs">
              <p className="text-ink-muted">Row errors</p>
              <p className="mt-1 text-lg font-semibold text-crimson tabular-nums">
                {preview.errorRows}
              </p>
            </div>
          </div>

          {error ? (
            <p className="rounded border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson">
              {error}
            </p>
          ) : null}

          <div className="overflow-hidden rounded-lg border border-ledger-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-ledger-border bg-ledger-row text-ink-muted">
                    <th className="px-3 py-2.5 font-medium">Row</th>
                    <th className="px-3 py-2.5 font-medium">Date</th>
                    <th className="px-3 py-2.5 font-medium">Merchant</th>
                    <th className="px-3 py-2.5 font-medium">Matched category</th>
                    <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ledger-border">
                  {preview.rows.map((row) => (
                    <tr key={row.rowIndex} className={row.isDuplicate ? "bg-ledger-row/60" : ""}>
                      <td className="px-3 py-2.5 text-ink-muted tabular-nums">{row.rowIndex}</td>
                      <td className="px-3 py-2.5 text-ink-muted tabular-nums">
                        {row.occurred_at ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-ink">
                        {row.merchant || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">
                        {row.category_name ?? "Uncategorized"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                        {row.signedAmount !== null
                          ? formatMoney(row.signedAmount, currency, { signed: true })
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.error ? (
                          <Badge tone="crimson">{row.error}</Badge>
                        ) : row.isDuplicate ? (
                          <Badge tone="amber">Duplicate</Badge>
                        ) : (
                          <Badge tone="jade">Ready</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-ledger-border px-4 py-3">
              <Button variant="secondary" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button onClick={handleCommit} disabled={loading || preview.validRows === 0}>
                {loading ? "Importing..." : `Import ${preview.validRows} rows`}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {step === 3 && commitResult ? (
        <section className="rounded-lg border border-ledger-border bg-surface p-8 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-jade" />
          <h2 className="mt-3 text-lg font-semibold text-ink">Statement import complete</h2>
          <p className="mt-1 text-sm text-ink-muted tabular-nums">
            Imported {commitResult.importedCount} new transactions and skipped{" "}
            {commitResult.skippedCount} duplicate rows.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setStep(1);
                setPreview(null);
                setCsvText("");
              }}
            >
              Import another file
            </Button>
            <Button onClick={() => router.push("/transactions")}>View transactions</Button>
          </div>
        </section>
      ) : null}

      {batches.length > 0 ? (
        <section className="rounded-lg border border-ledger-border bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Recent import batches</h2>
          <div className="mt-3 divide-y divide-ledger-border text-xs">
            {batches.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-medium text-ink">{b.filename}</p>
                  <p className="text-ink-muted tabular-nums">{b.created_at.slice(0, 10)}</p>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <Badge tone="jade">{b.imported_rows} imported</Badge>
                  <Badge tone="neutral">{b.skipped_rows} skipped</Badge>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
