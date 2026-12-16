import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/client";
import { seedDemoUser } from "@/db/seed";
import { listAccounts } from "@/lib/services/accounts";
import { commitCsvImport, previewCsvImport } from "@/lib/services/imports";
import { applyRulesToTransactions } from "@/lib/services/rules";
import { createTransaction } from "@/lib/services/transactions";

describe("csv import and rules service integration", () => {
  it("previews sample bank CSV, flags 5 seeded duplicates, imports 13 new rows, and skips re-imports", () => {
    const db = createTestDb();
    try {
      const { userId } = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      const accounts = listAccounts(db, userId);
      const bca = accounts.find((a) => a.name === "BCA Checking")!;

      const csvPath = path.join(process.cwd(), "examples", "sample-bank-statement.csv");
      const csvText = fs.readFileSync(csvPath, "utf8");

      const preview = previewCsvImport(db, userId, {
        account_id: bca.id,
        csv_text: csvText,
      });

      expect(preview.totalRows).toBe(18);
      expect(preview.duplicateRows).toBe(5);
      expect(preview.validRows).toBe(13);
      expect(preview.errorRows).toBe(0);

      const toCommit = preview.rows
        .filter((r) => !r.error && !r.isDuplicate)
        .map((r) => ({
          occurred_at: r.occurred_at!,
          merchant: r.merchant,
          type: r.type!,
          amount: r.amount!,
          category_id: r.category_id,
          notes: r.notes,
        }));

      const committed = commitCsvImport(db, userId, {
        account_id: bca.id,
        filename: "sample-bank-statement.csv",
        total_rows: preview.totalRows,
        rows: toCommit,
      });

      expect(committed.importedCount).toBe(13);

      // Re-importing the exact same CSV detects all 18 rows as duplicates
      const secondPreview = previewCsvImport(db, userId, {
        account_id: bca.id,
        csv_text: csvText,
      });
      expect(secondPreview.duplicateRows).toBe(18);
      expect(secondPreview.validRows).toBe(0);
    } finally {
      db.close();
    }
  });

  it("supports dry-run and live rule application on uncategorized transactions", () => {
    const db = createTestDb();
    try {
      const { userId } = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      const bca = listAccounts(db, userId).find((a) => a.name === "BCA Checking")!;

      const uncat = createTransaction(db, userId, {
        account_id: bca.id,
        type: "expense",
        amount: 45_000,
        occurred_at: "2026-12-01",
        merchant: "Kopi Tuku Kemang",
        category_id: null,
      });

      const dry = applyRulesToTransactions(db, userId, {
        scope: "uncategorized",
        dryRun: true,
      });
      expect(dry.dryRun).toBe(true);
      expect(dry.updatedCount).toBeGreaterThanOrEqual(1);

      const stillUncat = db
        .prepare("SELECT category_id FROM transactions WHERE id = ?")
        .get(uncat.transaction.id) as { category_id: string | null };
      expect(stillUncat.category_id).toBeNull();

      const live = applyRulesToTransactions(db, userId, {
        scope: "uncategorized",
        dryRun: false,
      });
      expect(live.dryRun).toBe(false);
      expect(live.updatedCount).toBeGreaterThanOrEqual(1);

      const categorized = db
        .prepare("SELECT category_id FROM transactions WHERE id = ?")
        .get(uncat.transaction.id) as { category_id: string | null };
      expect(categorized.category_id).not.toBeNull();
    } finally {
      db.close();
    }
  });
});
