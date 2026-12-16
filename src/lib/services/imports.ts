import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows, withTransaction } from "@/db/client";
import { NotFoundError, ValidationError } from "@/lib/api-errors";
import {
  type ColumnMapping,
  computeDedupeHash,
  detectColumnMapping,
  parseCsv,
  parseFlexibleDate,
} from "@/lib/domain/csv";
import { parseMoneyInput } from "@/lib/domain/money";
import { evaluateRules } from "@/lib/domain/rules";
import { listRules } from "@/lib/services/rules";
import type { CurrencyCode, ImportBatch } from "@/types/models";

export interface ImportPreviewRow {
  rowIndex: number;
  occurred_at: string | null;
  merchant: string;
  notes: string;
  type: "income" | "expense" | null;
  amount: number | null;
  signedAmount: number | null;
  category_id: string | null;
  category_name: string | null;
  matchedRuleName: string | null;
  dedupeHash: string | null;
  isDuplicate: boolean;
  error: string | null;
}

export interface ImportPreviewResult {
  delimiter: "," | ";" | "\t";
  headers: string[];
  mapping: ColumnMapping;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: ImportPreviewRow[];
}

function getUserCurrency(db: DatabaseSync, userId: string): CurrencyCode {
  const row = db
    .prepare("SELECT currency FROM users WHERE id = ?")
    .get(userId) as { currency: CurrencyCode } | undefined;
  return row?.currency ?? "IDR";
}

function assertAccountOwned(db: DatabaseSync, userId: string, accountId: string): void {
  const row = db
    .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
    .get(accountId, userId);
  if (!row) {
    throw new NotFoundError("Target account not found");
  }
}

export function previewCsvImport(
  db: DatabaseSync,
  userId: string,
  input: {
    account_id: string;
    csv_text: string;
    mapping?: ColumnMapping;
  }
): ImportPreviewResult {
  assertAccountOwned(db, userId, input.account_id);
  const currency = getUserCurrency(db, userId);

  const parsed = parseCsv(input.csv_text);
  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    throw new ValidationError("CSV file contains no data rows");
  }

  const mapping = input.mapping ?? detectColumnMapping(parsed.headers);
  const rules = listRules(db, userId);

  const categories = db
    .prepare("SELECT id, name FROM categories WHERE user_id = ?")
    .all(userId) as Array<{ id: string; name: string }>;
  const categoryNameMap = new Map(categories.map((c) => [String(c.id), String(c.name)]));

  const existingHashes = new Set(
    (
      db
        .prepare("SELECT dedupe_hash FROM transactions WHERE user_id = ? AND dedupe_hash IS NOT NULL")
        .all(userId) as Array<{ dedupe_hash: string }>
    ).map((r) => String(r.dedupe_hash))
  );

  // Also index existing transactions by natural key so seeded rows without dedupe_hash still deduplicate accurately
  const existingNaturalKeys = new Set(
    (
      db
        .prepare(
          "SELECT account_id, occurred_at, signed_amount, merchant FROM transactions WHERE user_id = ?"
        )
        .all(userId) as Array<{
        account_id: string;
        occurred_at: string;
        signed_amount: number;
        merchant: string;
      }>
    ).map((r) =>
      computeDedupeHash({
        accountId: String(r.account_id),
        occurredAt: String(r.occurred_at),
        signedAmount: Number(r.signed_amount),
        merchant: String(r.merchant),
      })
    )
  );

  const seenInFile = new Set<string>();
  const previewRows: ImportPreviewRow[] = [];

  parsed.rows.forEach((cells, idx) => {
    const rawDate = mapping.date !== null ? (cells[mapping.date] ?? "") : "";
    const rawMerchant = mapping.merchant !== null ? (cells[mapping.merchant] ?? "") : "";
    const rawNotes = mapping.notes !== null ? (cells[mapping.notes] ?? "") : "";
    const rawType = mapping.type !== null ? (cells[mapping.type] ?? "").toLowerCase() : "";

    const occurredAt = parseFlexibleDate(rawDate);
    const merchant = rawMerchant.trim();

    let signedAmount: number | null = null;
    let amount: number | null = null;
    let txType: "income" | "expense" | null = null;

    if (mapping.debit !== null || mapping.credit !== null) {
      const debitVal =
        mapping.debit !== null ? parseMoneyInput(cells[mapping.debit] ?? "", currency) : null;
      const creditVal =
        mapping.credit !== null ? parseMoneyInput(cells[mapping.credit] ?? "", currency) : null;

      if (creditVal !== null && Math.abs(creditVal) > 0) {
        amount = Math.abs(creditVal);
        signedAmount = amount;
        txType = "income";
      } else if (debitVal !== null && Math.abs(debitVal) > 0) {
        amount = Math.abs(debitVal);
        signedAmount = -amount;
        txType = "expense";
      }
    } else if (mapping.amount !== null) {
      const parsedAmount = parseMoneyInput(cells[mapping.amount] ?? "", currency);
      if (parsedAmount !== null && parsedAmount !== 0) {
        amount = Math.abs(parsedAmount);
        if (rawType.includes("credit") || rawType.includes("income") || rawType === "cr") {
          txType = "income";
          signedAmount = amount;
        } else if (rawType.includes("debit") || rawType.includes("expense") || rawType === "dr") {
          txType = "expense";
          signedAmount = -amount;
        } else {
          txType = parsedAmount > 0 ? "income" : "expense";
          signedAmount = parsedAmount;
        }
      }
    }

    let error: string | null = null;
    if (!occurredAt) {
      error = "Invalid or missing date";
    } else if (!merchant) {
      error = "Missing merchant or description";
    } else if (amount === null || signedAmount === null || txType === null) {
      error = "Invalid or zero amount";
    }

    let dedupeHash: string | null = null;
    let isDuplicate = false;
    let categoryId: string | null = null;
    let categoryName: string | null = null;
    let matchedRuleName: string | null = null;

    if (!error && occurredAt && signedAmount !== null && amount !== null && txType) {
      dedupeHash = computeDedupeHash({
        accountId: input.account_id,
        occurredAt,
        signedAmount,
        merchant,
      });
      isDuplicate =
        existingHashes.has(dedupeHash) ||
        existingNaturalKeys.has(dedupeHash) ||
        seenInFile.has(dedupeHash);
      seenInFile.add(dedupeHash);

      const ruleMatch = evaluateRules(
        { merchant, notes: rawNotes, type: txType, amount },
        rules
      );
      if (ruleMatch) {
        categoryId = ruleMatch.categoryId;
        categoryName = categoryNameMap.get(categoryId) ?? null;
        matchedRuleName = ruleMatch.ruleName;
      }
    }

    previewRows.push({
      rowIndex: idx + 1,
      occurred_at: occurredAt,
      merchant,
      notes: rawNotes.trim(),
      type: txType,
      amount,
      signedAmount,
      category_id: categoryId,
      category_name: categoryName,
      matchedRuleName,
      dedupeHash,
      isDuplicate,
      error,
    });
  });

  const errorRows = previewRows.filter((r) => r.error !== null).length;
  const duplicateRows = previewRows.filter((r) => r.error === null && r.isDuplicate).length;
  const validRows = previewRows.filter((r) => r.error === null && !r.isDuplicate).length;

  return {
    delimiter: parsed.delimiter,
    headers: parsed.headers,
    mapping,
    totalRows: previewRows.length,
    validRows,
    duplicateRows,
    errorRows,
    rows: previewRows,
  };
}

export function commitCsvImport(
  db: DatabaseSync,
  userId: string,
  input: {
    account_id: string;
    filename: string;
    total_rows: number;
    rows: Array<{
      occurred_at: string;
      merchant: string;
      type: "income" | "expense";
      amount: number;
      category_id?: string | null;
      notes?: string;
    }>;
  }
): { batch: ImportBatch; importedCount: number; skippedCount: number } {
  assertAccountOwned(db, userId, input.account_id);

  const validCategoryIds = new Set(
    (
      db.prepare("SELECT id FROM categories WHERE user_id = ?").all(userId) as Array<{ id: string }>
    ).map((c) => String(c.id))
  );

  const existingHashes = new Set(
    (
      db
        .prepare("SELECT dedupe_hash FROM transactions WHERE user_id = ? AND dedupe_hash IS NOT NULL")
        .all(userId) as Array<{ dedupe_hash: string }>
    ).map((r) => String(r.dedupe_hash))
  );

  const existingNaturalKeys = new Set(
    (
      db
        .prepare(
          "SELECT account_id, occurred_at, signed_amount, merchant FROM transactions WHERE user_id = ?"
        )
        .all(userId) as Array<{
        account_id: string;
        occurred_at: string;
        signed_amount: number;
        merchant: string;
      }>
    ).map((r) =>
      computeDedupeHash({
        accountId: String(r.account_id),
        occurredAt: String(r.occurred_at),
        signedAmount: Number(r.signed_amount),
        merchant: String(r.merchant),
      })
    )
  );

  const batchId = randomUUID();
  const now = new Date().toISOString();
  let importedCount = 0;
  let skippedCount = 0;

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO import_batches (id, user_id, filename, total_rows, imported_rows, skipped_rows, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?)`
    ).run(batchId, userId, input.filename, input.total_rows, now);

    const insertTx = db.prepare(
      `INSERT INTO transactions (
         id, user_id, account_id, category_id, type, amount, signed_amount,
         occurred_at, merchant, notes, transfer_group_id, import_batch_id,
         dedupe_hash, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
    );

    const seenInBatch = new Set<string>();

    for (const row of input.rows) {
      const signedAmount = row.type === "income" ? row.amount : -row.amount;
      const dedupeHash = computeDedupeHash({
        accountId: input.account_id,
        occurredAt: row.occurred_at,
        signedAmount,
        merchant: row.merchant,
      });

      if (
        existingHashes.has(dedupeHash) ||
        existingNaturalKeys.has(dedupeHash) ||
        seenInBatch.has(dedupeHash)
      ) {
        skippedCount++;
        continue;
      }

      seenInBatch.add(dedupeHash);
      const categoryId =
        row.category_id && validCategoryIds.has(row.category_id) ? row.category_id : null;

      insertTx.run(
        randomUUID(),
        userId,
        input.account_id,
        categoryId,
        row.type,
        row.amount,
        signedAmount,
        row.occurred_at,
        row.merchant.trim(),
        row.notes?.trim() ?? "",
        batchId,
        dedupeHash,
        now,
        now
      );
      importedCount++;
    }

    const totalSkipped = Math.max(skippedCount, input.total_rows - importedCount);
    db.prepare(
      `UPDATE import_batches SET imported_rows = ?, skipped_rows = ? WHERE id = ?`
    ).run(importedCount, totalSkipped, batchId);
  });

  const batchRow = db
    .prepare("SELECT * FROM import_batches WHERE id = ?")
    .get(batchId);
  const batch = toPlainRow<ImportBatch>(batchRow);

  return {
    batch: {
      ...batch,
      total_rows: Number(batch.total_rows),
      imported_rows: Number(batch.imported_rows),
      skipped_rows: Number(batch.skipped_rows),
    },
    importedCount,
    skippedCount,
  };
}

export function listImportBatches(db: DatabaseSync, userId: string): ImportBatch[] {
  const rows = db
    .prepare("SELECT * FROM import_batches WHERE user_id = ? ORDER BY created_at DESC LIMIT 15")
    .all(userId);
  return toPlainRows<ImportBatch>(rows).map((b) => ({
    ...b,
    total_rows: Number(b.total_rows),
    imported_rows: Number(b.imported_rows),
    skipped_rows: Number(b.skipped_rows),
  }));
}
