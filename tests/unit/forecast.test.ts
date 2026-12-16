import { describe, expect, it } from "vitest";
import { generateCashflowForecast } from "@/lib/domain/forecast";

describe("forecast domain engine", () => {
  const refDate = new Date("2026-12-02T00:00:00Z");

  const recurringItems = [
    {
      merchant: "PT Teknologi Nusantara",
      type: "income" as const,
      amount: 10_000_000,
      cadence: "monthly" as const,
      next_due_date: "2026-12-25",
      is_active: 1,
    },
    {
      merchant: "Kost Menteng",
      type: "expense" as const,
      amount: 4_000_000,
      cadence: "monthly" as const,
      next_due_date: "2027-01-01",
      is_active: 1,
    },
  ];

  // Historical transactions include both recurring merchants (must NOT be double-counted)
  // and discretionary spend (~3,000,000/month)
  const historicalTransactions = [
    { type: "income" as const, amount: 10_000_000, occurred_at: "2026-10-25", merchant: "PT Teknologi Nusantara" },
    { type: "expense" as const, amount: 4_000_000, occurred_at: "2026-10-01", merchant: "Kost Menteng" },
    { type: "expense" as const, amount: 3_000_000, occurred_at: "2026-10-12", merchant: "Superindo" },
    { type: "income" as const, amount: 10_000_000, occurred_at: "2026-11-25", merchant: "PT Teknologi Nusantara" },
    { type: "expense" as const, amount: 4_000_000, occurred_at: "2026-11-01", merchant: "Kost Menteng" },
    { type: "expense" as const, amount: 3_000_000, occurred_at: "2026-11-12", merchant: "Superindo" },
    { type: "transfer" as const, amount: 5_000_000, occurred_at: "2026-11-20", merchant: "Savings Transfer" },
  ];

  it("eliminates double-counting of recurring merchants and projects baseline surplus", () => {
    const result = generateCashflowForecast({
      currentLiquidBalance: 20_000_000,
      safetyThreshold: 5_000_000,
      recurringItems,
      historicalTransactions,
      horizonMonths: 6,
      referenceDate: refDate,
    });

    expect(result.discretionaryMonthlyBaseline).toBe(3_000_000);
    expect(result.recurringMonthlyInflow).toBe(10_000_000);
    expect(result.recurringMonthlyOutflow).toBe(4_000_000);
    expect(result.baseline).toHaveLength(6);
    // Net per month = 10M - (4M + 3M) = +3M -> 20M + 6*3M = 38M
    expect(result.baselineSummary.endingBalance).toBe(38_000_000);
    expect(result.summary.breachDate).toBeNull();
    expect(result.summary.runwayMonths).toBeNull();
  });

  it("models income drops, discretionary cuts, one-time expenses, and breach dates", () => {
    const result = generateCashflowForecast({
      currentLiquidBalance: 10_000_000,
      safetyThreshold: 5_000_000,
      recurringItems,
      historicalTransactions,
      horizonMonths: 6,
      referenceDate: refDate,
      scenario: {
        monthlyIncomeDelta: -6_000_000, // inflow drops to 4M, outflow 7M => -3M/mo
        discretionaryCutPercent: 0,
        oneTimeExpenses: [{ label: "Medical bill", amount: 2_000_000, monthOffset: 1 }],
      },
    });

    // Month 1: 10M + (4M - 7M - 2M) = 5M; Month 2: 5M - 3M = 2M < 5M threshold!
    expect(result.scenario[0].endingBalance).toBe(5_000_000);
    expect(result.scenario[1].endingBalance).toBe(2_000_000);
    expect(result.summary.breachDate).toBe(result.scenario[1].date);
    expect(result.summary.runwayMonths).not.toBeNull();
    expect(result.summary.safeToSpendMonthly).toBe(0);
  });
});
