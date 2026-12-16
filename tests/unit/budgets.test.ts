import { describe, expect, it } from "vitest";
import { evaluateBudgets } from "@/lib/domain/budgets";

describe("budgets domain engine", () => {
  it("classifies on_track, at_risk, and exceeded budgets with accurate pacing metrics", () => {
    const refDate = new Date("2026-11-15T00:00:00Z"); // 15 of 30 days elapsed
    const budgets = [
      {
        id: "b1",
        user_id: "u1",
        category_id: "c-groceries",
        category_name: "Groceries",
        category_color: "#4D8B55",
        month: "2026-11",
        limit_amount: 2_000_000,
        rollover: 0,
        created_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "b2",
        user_id: "u1",
        category_id: "c-dining",
        category_name: "Dining & Coffee",
        category_color: "#C97A16",
        month: "2026-11",
        limit_amount: 1_000_000,
        rollover: 0,
        created_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "b3",
        user_id: "u1",
        category_id: "c-shopping",
        category_name: "Shopping",
        category_color: "#9E5A63",
        month: "2026-11",
        limit_amount: 500_000,
        rollover: 0,
        created_at: "2026-11-01T00:00:00Z",
      },
    ];

    const transactions = [
      { category_id: "c-groceries", type: "expense" as const, amount: 800_000, occurred_at: "2026-11-05" },
      { category_id: "c-dining", type: "expense" as const, amount: 700_000, occurred_at: "2026-11-10" }, // projects to 1.4M > 1.0M
      { category_id: "c-shopping", type: "expense" as const, amount: 650_000, occurred_at: "2026-11-12" },
      { category_id: "c-groceries", type: "income" as const, amount: 999_999, occurred_at: "2026-11-12" }, // ignored
      { category_id: "c-groceries", type: "expense" as const, amount: 999_999, occurred_at: "2026-10-12" }, // wrong month
    ];

    const evaluated = evaluateBudgets(budgets, transactions, "2026-11", refDate);
    const byName = new Map(evaluated.map((b) => [b.category_name, b]));

    expect(byName.get("Groceries")?.status).toBe("on_track");
    expect(byName.get("Groceries")?.spent).toBe(800_000);
    expect(byName.get("Groceries")?.remaining).toBe(1_200_000);

    expect(byName.get("Dining & Coffee")?.status).toBe("at_risk");
    expect(byName.get("Dining & Coffee")?.projectedSpend).toBe(1_400_000);

    expect(byName.get("Shopping")?.status).toBe("exceeded");
    expect(byName.get("Shopping")?.remaining).toBe(-150_000);
  });
});
