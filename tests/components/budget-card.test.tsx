import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BudgetCard } from "@/components/budgets/BudgetCard";
import type { EvaluatedBudget } from "@/types/models";

function makeBudget(overrides: Partial<EvaluatedBudget>): EvaluatedBudget {
  return {
    id: "b1",
    user_id: "u1",
    category_id: "c1",
    category_name: "Groceries",
    category_color: "#4D8B55",
    month: "2026-12",
    limit_amount: 2_000_000,
    rollover: 0,
    created_at: "2026-12-01T00:00:00Z",
    spent: 800_000,
    remaining: 1_200_000,
    percentUsed: 40,
    dailyPace: 40_000,
    projectedSpend: 1_200_000,
    status: "on_track",
    ...overrides,
  };
}

describe("BudgetCard component", () => {
  it("renders On track, Spending fast, and Exceeded status badges cleanly", () => {
    const { rerender } = render(
      <BudgetCard budget={makeBudget({ status: "on_track" })} currency="IDR" />
    );
    expect(screen.getByText("On track")).toBeInTheDocument();
    expect(screen.getByText("40.0%")).toBeInTheDocument();

    rerender(
      <BudgetCard
        budget={makeBudget({
          category_name: "Dining & Coffee",
          status: "at_risk",
          percentUsed: 88.5,
          projectedSpend: 2_300_000,
        })}
        currency="IDR"
      />
    );
    expect(screen.getByText("Spending fast")).toBeInTheDocument();
    expect(screen.getByText("88.5%")).toBeInTheDocument();

    rerender(
      <BudgetCard
        budget={makeBudget({
          category_name: "Shopping",
          status: "exceeded",
          spent: 2_500_000,
          remaining: -500_000,
          percentUsed: 125,
        })}
        currency="IDR"
      />
    );
    expect(screen.getByText("Exceeded")).toBeInTheDocument();
    expect(screen.getByText("125.0%")).toBeInTheDocument();
  });
});
