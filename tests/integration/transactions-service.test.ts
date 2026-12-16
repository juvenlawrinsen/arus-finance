import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/client";
import { seedDemoUser } from "@/db/seed";
import { createAccount, getAccountById } from "@/lib/services/accounts";
import {
  bulkTransactions,
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "@/lib/services/transactions";

describe("transactions service integration", () => {
  it("creates paired transfers atomically and deletes both legs together", () => {
    const db = createTestDb();
    try {
      const { userId } = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      const checking = createAccount(db, userId, {
        name: "Test Checking",
        type: "checking",
        opening_balance: 5_000_000,
      });
      const savings = createAccount(db, userId, {
        name: "Test Savings",
        type: "savings",
        opening_balance: 1_000_000,
      });

      const created = createTransaction(db, userId, {
        account_id: checking.id,
        to_account_id: savings.id,
        type: "transfer",
        amount: 1_500_000,
        occurred_at: "2026-12-01",
        merchant: "Emergency transfer",
        notes: "Monthly reserve",
      });

      expect(created.transaction.signed_amount).toBe(-1_500_000);
      expect(created.pairedTransaction?.signed_amount).toBe(1_500_000);
      expect(created.transaction.transfer_group_id).toBe(
        created.pairedTransaction?.transfer_group_id
      );

      expect(getAccountById(db, userId, checking.id).current_balance).toBe(3_500_000);
      expect(getAccountById(db, userId, savings.id).current_balance).toBe(2_500_000);

      const del = deleteTransaction(db, userId, created.transaction.id);
      expect(del.deletedCount).toBe(2);
      expect(getAccountById(db, userId, checking.id).current_balance).toBe(5_000_000);
      expect(getAccountById(db, userId, savings.id).current_balance).toBe(1_000_000);
    } finally {
      db.close();
    }
  });

  it("supports filtering, updating, and bulk recategorize/delete", () => {
    const db = createTestDb();
    try {
      const { userId } = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      const acc = createAccount(db, userId, {
        name: "Wallet",
        type: "ewallet",
        opening_balance: 500_000,
      });
      const groceriesCat = db
        .prepare("SELECT id FROM categories WHERE user_id = ? AND name = 'Groceries'")
        .get(userId) as { id: string };

      const t1 = createTransaction(db, userId, {
        account_id: acc.id,
        type: "expense",
        amount: 50_000,
        occurred_at: "2026-12-01",
        merchant: "Local Mart A",
      });
      const t2 = createTransaction(db, userId, {
        account_id: acc.id,
        type: "expense",
        amount: 75_000,
        occurred_at: "2026-12-02",
        merchant: "Local Mart B",
      });

      const updated = updateTransaction(db, userId, t1.transaction.id, {
        amount: 60_000,
      });
      expect(updated.signed_amount).toBe(-60_000);

      const recat = bulkTransactions(db, userId, {
        action: "recategorize",
        ids: [t1.transaction.id, t2.transaction.id],
        category_id: String(groceriesCat.id),
      });
      expect(recat.affectedCount).toBe(2);

      const filtered = listTransactions(db, userId, {
        accountId: acc.id,
        search: "Local Mart",
      });
      expect(filtered.total).toBe(2);
      expect(filtered.items.every((i) => i.category_name === "Groceries")).toBe(true);

      const bulkDel = bulkTransactions(db, userId, {
        action: "delete",
        ids: [t1.transaction.id, t2.transaction.id],
      });
      expect(bulkDel.affectedCount).toBe(2);
      expect(getAccountById(db, userId, acc.id).current_balance).toBe(500_000);
    } finally {
      db.close();
    }
  });
});
