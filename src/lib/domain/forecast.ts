import { normalizeMerchant } from "@/lib/domain/recurring";
import type { RecurringCadence, RecurringItem, TransactionType } from "@/types/models";

export interface ForecastHistoricalTransaction {
  type: TransactionType;
  amount: number;
  occurred_at: string;
  merchant: string;
}

export interface OneTimePlannedExpense {
  id?: string;
  label: string;
  amount: number;
  monthOffset: number;
}

export interface ForecastScenarioInput {
  monthlyIncomeDelta?: number;
  discretionaryCutPercent?: number;
  oneTimeExpenses?: OneTimePlannedExpense[];
}

export interface ForecastInput {
  currentLiquidBalance: number;
  safetyThreshold: number;
  recurringItems: Array<Pick<RecurringItem, "merchant" | "type" | "amount" | "cadence" | "next_due_date" | "is_active">>;
  historicalTransactions: ForecastHistoricalTransaction[];
  horizonMonths: 3 | 6 | 12;
  referenceDate?: Date;
  scenario?: ForecastScenarioInput;
}

export interface ForecastPoint {
  monthIndex: number;
  month: string;
  date: string;
  label: string;
  inflow: number;
  outflow: number;
  net: number;
  endingBalance: number;
  lowBand: number;
  highBand: number;
}

export interface ForecastSummary {
  endingBalance: number;
  lowestBalance: number;
  lowestBalanceDate: string;
  breachDate: string | null;
  runwayMonths: number | null;
  cashReserveMonths: number;
  monthlyBurnRate: number;
  averageMonthlyInflow: number;
  averageMonthlyNet: number;
  savingsRate: number;
  safeToSpendMonthly: number;
  safeToSpendDaily: number;
}

export interface ForecastResult {
  horizonMonths: 3 | 6 | 12;
  currentLiquidBalance: number;
  safetyThreshold: number;
  discretionaryMonthlyBaseline: number;
  nonRecurringIncomeBaseline: number;
  recurringMonthlyInflow: number;
  recurringMonthlyOutflow: number;
  baseline: ForecastPoint[];
  scenario: ForecastPoint[];
  baselineSummary: ForecastSummary;
  summary: ForecastSummary;
}

function monthKeyFromDate(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function addMonths(base: Date, offset: number): { month: string; date: string; label: string } {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, 1));
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const endDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), lastDay));
  const month = monthKeyFromDate(d);
  const date = `${month}-${String(lastDay).padStart(2, "0")}`;
  const label = endDate.toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  return { month, date, label };
}

function monthlyEquivalent(amount: number, cadence: RecurringCadence): number {
  if (cadence === "weekly") return Math.round((amount * 52) / 12);
  if (cadence === "biweekly") return Math.round((amount * 26) / 12);
  if (cadence === "monthly") return amount;
  return 0; // Yearly items are scheduled on their actual due month
}

function medianOrTrimmed(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length >= 4) {
    // Drop highest outlier if single spike exists, average the rest
    const trimmed = sorted.slice(0, sorted.length - 1);
    return Math.round(trimmed.reduce((sum, v) => sum + v, 0) / trimmed.length);
  }
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function summarizeCurve(
  points: ForecastPoint[],
  currentLiquidBalance: number,
  safetyThreshold: number
): ForecastSummary {
  if (points.length === 0) {
    return {
      endingBalance: currentLiquidBalance,
      lowestBalance: currentLiquidBalance,
      lowestBalanceDate: "",
      breachDate: currentLiquidBalance < safetyThreshold ? "Now" : null,
      runwayMonths: currentLiquidBalance <= 0 ? 0 : null,
      cashReserveMonths: 99,
      monthlyBurnRate: 0,
      averageMonthlyInflow: 0,
      averageMonthlyNet: 0,
      savingsRate: 0,
      safeToSpendMonthly: 0,
      safeToSpendDaily: 0,
    };
  }

  let lowestPoint = points[0];
  let breachDate: string | null = null;

  for (const pt of points) {
    if (pt.endingBalance < lowestPoint.endingBalance) {
      lowestPoint = pt;
    }
    if (breachDate === null && pt.endingBalance < safetyThreshold) {
      breachDate = pt.date;
    }
  }

  const totalInflow = points.reduce((sum, pt) => sum + pt.inflow, 0);
  const totalOutflow = points.reduce((sum, pt) => sum + pt.outflow, 0);
  const averageMonthlyInflow = Math.round(totalInflow / points.length);
  const monthlyBurnRate = Math.round(totalOutflow / points.length);
  const averageMonthlyNet = Math.round((totalInflow - totalOutflow) / points.length);

  const savingsRate =
    averageMonthlyInflow > 0
      ? Math.round(((averageMonthlyInflow - monthlyBurnRate) / averageMonthlyInflow) * 1000) / 10
      : 0;

  let runwayMonths: number | null = null;
  if (currentLiquidBalance <= 0) {
    runwayMonths = 0;
  } else if (averageMonthlyNet < 0) {
    runwayMonths = Math.max(
      0,
      Math.round((currentLiquidBalance / Math.abs(averageMonthlyNet)) * 10) / 10
    );
  }

  const cashReserveMonths =
    monthlyBurnRate > 0
      ? Math.max(0, Math.round((currentLiquidBalance / monthlyBurnRate) * 10) / 10)
      : 99;

  // Maximum extra monthly discretionary spend without breaching safetyThreshold at any month k
  let minHeadroomPerMonth = Number.POSITIVE_INFINITY;
  for (const pt of points) {
    const headroom = (pt.endingBalance - safetyThreshold) / pt.monthIndex;
    if (headroom < minHeadroomPerMonth) {
      minHeadroomPerMonth = headroom;
    }
  }

  const safeToSpendMonthly = Math.max(
    0,
    Number.isFinite(minHeadroomPerMonth) ? Math.floor(minHeadroomPerMonth) : 0
  );
  const safeToSpendDaily = Math.floor(safeToSpendMonthly / 30);

  return {
    endingBalance: points[points.length - 1].endingBalance,
    lowestBalance: lowestPoint.endingBalance,
    lowestBalanceDate: lowestPoint.date,
    breachDate,
    runwayMonths,
    cashReserveMonths,
    monthlyBurnRate,
    averageMonthlyInflow,
    averageMonthlyNet,
    savingsRate,
    safeToSpendMonthly,
    safeToSpendDaily,
  };
}

/**
 * Generates baseline and what-if scenario cashflow projections over 3, 6, or 12 months.
 * Excludes active recurring merchants from historical discretionary averages to prevent double-counting.
 */
export function generateCashflowForecast(input: ForecastInput): ForecastResult {
  const referenceDate = input.referenceDate ?? new Date();
  const activeRecurring = input.recurringItems.filter((item) => item.is_active === 1);

  const recurringMerchantSet = new Set(
    activeRecurring.map((item) => `${normalizeMerchant(item.merchant)}|${item.type}`)
  );

  const currentMonthKey = monthKeyFromDate(referenceDate);
  const monthlyExpenseTotals = new Map<string, number>();
  const monthlyIncomeTotals = new Map<string, number>();

  for (const tx of input.historicalTransactions) {
    if (tx.type === "transfer") {
      continue;
    }
    const key = `${normalizeMerchant(tx.merchant)}|${tx.type}`;
    if (recurringMerchantSet.has(key)) {
      continue;
    }
    const txMonth = tx.occurred_at.slice(0, 7);
    // Exclude partial in-progress current month from baseline averages if completed months exist
    if (txMonth >= currentMonthKey) {
      continue;
    }
    if (tx.type === "expense") {
      monthlyExpenseTotals.set(txMonth, (monthlyExpenseTotals.get(txMonth) ?? 0) + tx.amount);
    } else if (tx.type === "income") {
      monthlyIncomeTotals.set(txMonth, (monthlyIncomeTotals.get(txMonth) ?? 0) + tx.amount);
    }
  }

  const discretionaryMonthlyBaseline = medianOrTrimmed(Array.from(monthlyExpenseTotals.values()));
  const nonRecurringIncomeBaseline =
    monthlyIncomeTotals.size > 0
      ? Math.round(
          Array.from(monthlyIncomeTotals.values()).reduce((sum, v) => sum + v, 0) /
            Math.max(monthlyExpenseTotals.size, monthlyIncomeTotals.size)
        )
      : 0;

  let recurringMonthlyInflow = 0;
  let recurringMonthlyOutflow = 0;
  const yearlyItems: Array<Pick<RecurringItem, "type" | "amount" | "next_due_date">> = [];

  for (const item of activeRecurring) {
    if (item.cadence === "yearly") {
      yearlyItems.push(item);
      continue;
    }
    const eq = monthlyEquivalent(item.amount, item.cadence);
    if (item.type === "income") {
      recurringMonthlyInflow += eq;
    } else {
      recurringMonthlyOutflow += eq;
    }
  }

  const monthlyIncomeDelta = Math.round(input.scenario?.monthlyIncomeDelta ?? 0);
  const discretionaryCutPercent = Math.min(
    100,
    Math.max(0, input.scenario?.discretionaryCutPercent ?? 0)
  );
  const oneTimeExpenses = input.scenario?.oneTimeExpenses ?? [];

  const baseline: ForecastPoint[] = [];
  const scenario: ForecastPoint[] = [];

  let baseBalance = input.currentLiquidBalance;
  let scenBalance = input.currentLiquidBalance;

  for (let m = 1; m <= input.horizonMonths; m++) {
    const { month, date, label } = addMonths(referenceDate, m);
    const targetMonthPart = Number(month.slice(5, 7));

    let yearlyIn = 0;
    let yearlyOut = 0;
    for (const yi of yearlyItems) {
      const dueMonth = Number(yi.next_due_date.slice(5, 7));
      if (dueMonth === targetMonthPart && yi.next_due_date <= date) {
        if (yi.type === "income") {
          yearlyIn += yi.amount;
        } else {
          yearlyOut += yi.amount;
        }
      }
    }

    const baseInflow = recurringMonthlyInflow + nonRecurringIncomeBaseline + yearlyIn;
    const baseOutflow = recurringMonthlyOutflow + discretionaryMonthlyBaseline + yearlyOut;
    const baseNet = baseInflow - baseOutflow;
    baseBalance += baseNet;

    const spread = Math.round(
      Math.max(discretionaryMonthlyBaseline * 0.1, Math.abs(baseNet) * 0.08) * Math.sqrt(m)
    );

    baseline.push({
      monthIndex: m,
      month,
      date,
      label,
      inflow: baseInflow,
      outflow: baseOutflow,
      net: baseNet,
      endingBalance: baseBalance,
      lowBand: baseBalance - spread,
      highBand: baseBalance + spread,
    });

    const oneTimeForMonth = oneTimeExpenses
      .filter((e) => e.monthOffset === m && e.amount > 0)
      .reduce((sum, e) => sum + Math.round(e.amount), 0);

    const adjustedDiscretionary = Math.round(
      discretionaryMonthlyBaseline * (1 - discretionaryCutPercent / 100)
    );
    const scenInflow = Math.max(0, baseInflow + monthlyIncomeDelta);
    const scenOutflow =
      recurringMonthlyOutflow + adjustedDiscretionary + yearlyOut + oneTimeForMonth;
    const scenNet = scenInflow - scenOutflow;
    scenBalance += scenNet;

    scenario.push({
      monthIndex: m,
      month,
      date,
      label,
      inflow: scenInflow,
      outflow: scenOutflow,
      net: scenNet,
      endingBalance: scenBalance,
      lowBand: scenBalance - spread,
      highBand: scenBalance + spread,
    });
  }

  return {
    horizonMonths: input.horizonMonths,
    currentLiquidBalance: input.currentLiquidBalance,
    safetyThreshold: input.safetyThreshold,
    discretionaryMonthlyBaseline,
    nonRecurringIncomeBaseline,
    recurringMonthlyInflow,
    recurringMonthlyOutflow,
    baseline,
    scenario,
    baselineSummary: summarizeCurve(
      baseline,
      input.currentLiquidBalance,
      input.safetyThreshold
    ),
    summary: summarizeCurve(scenario, input.currentLiquidBalance, input.safetyThreshold),
  };
}
