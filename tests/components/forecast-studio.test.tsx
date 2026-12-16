import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ForecastStudio } from "@/components/forecast/ForecastStudio";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

describe("ForecastStudio component", () => {
  const accounts = [
    {
      id: "acc-1",
      user_id: "u1",
      name: "BCA Checking",
      type: "checking" as const,
      opening_balance: 20_000_000,
      is_liquid: 1,
      is_archived: 0,
      created_at: "2026-01-01T00:00:00Z",
      current_balance: 20_000_000,
      transaction_count: 10,
    },
  ];

  const categories = [
    {
      id: "cat-1",
      user_id: "u1",
      name: "Salary",
      kind: "income" as const,
      color: "#0E7C66",
      icon: "briefcase",
    },
  ];

  const initialRecurring = [
    {
      id: "rec-1",
      user_id: "u1",
      account_id: "acc-1",
      category_id: "cat-1",
      merchant: "Employer Corp",
      type: "income" as const,
      amount: 10_000_000,
      cadence: "monthly" as const,
      next_due_date: "2026-12-25",
      is_active: 1,
      notes: "",
      created_at: "2026-01-01T00:00:00Z",
      account_name: "BCA Checking",
      category_name: "Salary",
      category_color: "#0E7C66",
    },
  ];

  const history = [
    { type: "expense" as const, amount: 4_000_000, occurred_at: "2026-10-10", merchant: "Groceries" },
    { type: "expense" as const, amount: 4_000_000, occurred_at: "2026-11-10", merchant: "Groceries" },
  ];

  it("recalculates ending balance and safe-to-spend live when sliders and planned expenses change", () => {
    render(
      <ForecastStudio
        currency="IDR"
        currentLiquidBalance={20_000_000}
        safetyThreshold={5_000_000}
        historicalTransactions={history}
        initialRecurring={initialRecurring}
        initialSuggestions={[]}
        accounts={accounts}
        categories={categories}
      />
    );

    expect(screen.getByRole("img", { name: /Cashflow forecast projection chart/i })).toBeInTheDocument();

    const initialEndingText = screen.getByTestId("forecast-ending-balance").textContent;

    const cutSlider = screen.getByLabelText(/Discretionary spend cut/i);
    fireEvent.change(cutSlider, { target: { value: "25" } });

    const updatedEndingText = screen.getByTestId("forecast-ending-balance").textContent;
    expect(updatedEndingText).not.toBe(initialEndingText);

    fireEvent.change(screen.getByLabelText(/Planned expense label/i), {
      target: { value: "Laptop" },
    });
    fireEvent.change(screen.getByLabelText(/Planned expense amount/i), {
      target: { value: "5000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add planned expense/i }));

    expect(screen.getByText("Laptop")).toBeInTheDocument();
    expect(screen.getByTestId("forecast-ending-balance").textContent).not.toBe(updatedEndingText);
  });
});
