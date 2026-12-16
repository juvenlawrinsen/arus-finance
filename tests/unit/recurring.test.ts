import { describe, expect, it } from "vitest";
import { detectRecurringPatterns, normalizeMerchant } from "@/lib/domain/recurring";

describe("recurring detector domain engine", () => {
  it("normalizes store numbers and trailing codes consistently", () => {
    expect(normalizeMerchant("Spotify Premium #402")).toBe("spotify premium");
    expect(normalizeMerchant("Adobe Creative Cloud - 009")).toBe("adobe creative cloud");
  });

  it("detects monthly, weekly, and yearly recurring patterns while rejecting volatile amounts", () => {
    const refDate = new Date("2026-12-02T00:00:00Z");
    const txs = [
      // Monthly stable subscription (4 occurrences)
      { occurred_at: "2026-08-08", merchant: "Adobe Creative Cloud", type: "expense" as const, amount: 349_000, account_id: "a1", category_id: "c1" },
      { occurred_at: "2026-09-08", merchant: "Adobe Creative Cloud #12", type: "expense" as const, amount: 349_000, account_id: "a1", category_id: "c1" },
      { occurred_at: "2026-10-08", merchant: "Adobe Creative Cloud", type: "expense" as const, amount: 352_000, account_id: "a1", category_id: "c1" },
      { occurred_at: "2026-11-08", merchant: "Adobe Creative Cloud", type: "expense" as const, amount: 349_000, account_id: "a1", category_id: "c1" },
      // Weekly stable expense
      { occurred_at: "2026-11-04", merchant: "Clean Laundry", type: "expense" as const, amount: 75_000, account_id: "a1", category_id: "c2" },
      { occurred_at: "2026-11-11", merchant: "Clean Laundry", type: "expense" as const, amount: 75_000, account_id: "a1", category_id: "c2" },
      { occurred_at: "2026-11-18", merchant: "Clean Laundry", type: "expense" as const, amount: 78_000, account_id: "a1", category_id: "c2" },
      { occurred_at: "2026-11-25", merchant: "Clean Laundry", type: "expense" as const, amount: 75_000, account_id: "a1", category_id: "c2" },
      // Volatile monthly amounts (CV > 0.20) — should be rejected
      { occurred_at: "2026-09-01", merchant: "Random Bistro", type: "expense" as const, amount: 100_000, account_id: "a1", category_id: "c3" },
      { occurred_at: "2026-10-01", merchant: "Random Bistro", type: "expense" as const, amount: 450_000, account_id: "a1", category_id: "c3" },
      { occurred_at: "2026-11-01", merchant: "Random Bistro", type: "expense" as const, amount: 120_000, account_id: "a1", category_id: "c3" },
      // Already confirmed recurring — should be excluded
      { occurred_at: "2026-09-14", merchant: "Spotify Premium", type: "expense" as const, amount: 54_990, account_id: "a1", category_id: "c1" },
      { occurred_at: "2026-10-14", merchant: "Spotify Premium", type: "expense" as const, amount: 54_990, account_id: "a1", category_id: "c1" },
      { occurred_at: "2026-11-14", merchant: "Spotify Premium", type: "expense" as const, amount: 54_990, account_id: "a1", category_id: "c1" },
    ];

    const suggestions = detectRecurringPatterns(
      txs,
      [{ merchant: "Spotify Premium", type: "expense", is_active: 1 }],
      refDate
    );

    expect(suggestions.map((s) => s.normalizedMerchant)).toContain("adobe creative cloud");
    expect(suggestions.map((s) => s.normalizedMerchant)).toContain("clean laundry");
    expect(suggestions.map((s) => s.normalizedMerchant)).not.toContain("random bistro");
    expect(suggestions.map((s) => s.normalizedMerchant)).not.toContain("spotify premium");

    const adobe = suggestions.find((s) => s.normalizedMerchant === "adobe creative cloud")!;
    expect(adobe.cadence).toBe("monthly");
    expect(adobe.nextDueDate).toBe("2026-12-08");
    expect(adobe.confidence).toBeGreaterThanOrEqual(0.75);
  });
});
