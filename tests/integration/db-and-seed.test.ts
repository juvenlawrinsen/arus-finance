import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { DEMO_USER_EMAIL, seedDemoUser } from "@/db/seed";
import { listAccounts } from "@/lib/services/accounts";
import { listCategories } from "@/lib/services/categories";
import { listTransactions } from "@/lib/services/transactions";

describe("database migrations and demo seeder integration", () => {
  it("runs migrations idempotently and seeds demo workspace with plain JS objects", () => {
    const db = createTestDb();
    try {
      expect(runMigrations(db)).toEqual([]);

      const first = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      expect(first.seeded).toBe(true);

      const second = seedDemoUser(db, new Date("2026-12-02T00:00:00Z"));
      expect(second.seeded).toBe(false);
      expect(second.userId).toBe(first.userId);

      const userRow = db
        .prepare("SELECT email FROM users WHERE id = ?")
        .get(first.userId) as { email: string };
      expect(userRow.email).toBe(DEMO_USER_EMAIL);

      const accounts = listAccounts(db, first.userId);
      expect(accounts).toHaveLength(4);
      expect(Object.getPrototypeOf(accounts[0])).toBe(Object.prototype);

      const categories = listCategories(db, first.userId);
      expect(categories).toHaveLength(12);

      const txResult = listTransactions(db, first.userId, { page: 1, pageSize: 200 });
      expect(txResult.total).toBeGreaterThanOrEqual(140);
      expect(Object.getPrototypeOf(txResult.items[0])).toBe(Object.prototype);
    } finally {
      db.close();
    }
  });
});
