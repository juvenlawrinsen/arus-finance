import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/client";
import { seedDemoUser } from "@/db/seed";
import { listAccounts } from "@/lib/services/accounts";
import { listEvaluatedBudgets, upsertBudget } from "@/lib/services/budgets";
import { computeUserForecast } from "@/lib/services/forecast";
import {
  createRecurringItem,
  listRecurringAndSuggestions,
} from "@/lib/services/recurring";

describe("budgets, recurring, and forecast services integration", () => {
  it("upserts budgets and computes forecast using only liquid accounts", () => {
    const db = createTestDb();
    try {
      const refDate = new Date("2026-12-02T00:00:00Z");
      const { userId } = seedDemoUser(db, refDate);
      const accounts = listAccounts(db, userId);

      const expectedLiquid = accounts
        .filter((a) => a.is_liquid === 1)
        .reduce((sum, a) => sum + a.current_balance, 0);

      const forecast = computeUserForecast(db, userId, {
        horizonMonths: 6,
        referenceDate: refDate,
      });
      expect(forecast.currentLiquidBalance).toBe(expectedLiquid);
      expect(forecast.baseline).toHaveLength(6);

      const groceriesCat = db
        .prepare("SELECT id FROM categories WHERE user_id = ? AND name = 'Groceries'")
        .get(userId) as { id: string };

      upsertBudget(db, userId, {
        category_id: String(groceriesCat.id),
        month: "2026-12",
        limit_amount: 3_500_000,
      });

      const summary = listEvaluatedBudgets(db, userId, "2026-12", refDate);
      const updated = summary.budgets.find((b) => b.category_name === "Groceries")!;
      expect(updated.limit_amount).toBe(3_500_000);
    } finally {
      db.close();
    }
  });

  it("detects recurring suggestions from demo data and removes suggestion once confirmed", () => {
    const db = createTestDb();
    try {
      const refDate = new Date("2026-12-02T00:00:00Z");
      const { userId } = seedDemoUser(db, refDate);

      const before = listRecurringAndSuggestions(db, userId, refDate);
      expect(before.items).toHaveLength(6);
      expect(before.suggestions.length).toBeGreaterThanOrEqual(1);

      const target = before.suggestions[0];
      createRecurringItem(db, userId, {
        account_id: target.accountId,
        category_id: target.categoryId,
        merchant: target.merchant,
        type: target.type,
        amount: target.averageAmount,
        cadence: target.cadence,
        next_due_date: target.nextDueDate,
      });

      const after = listRecurringAndSuggestions(db, userId, refDate);
      expect(after.items).toHaveLength(7);
      expect(
        after.suggestions.some((s) => s.normalizedMerchant === target.normalizedMerchant)
      ).toBe(false);
    } finally {
      db.close();
    }
  });
});
