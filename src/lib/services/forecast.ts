import type { DatabaseSync } from "node:sqlite";
import { toPlainRows } from "@/db/client";
import {
  type ForecastHistoricalTransaction,
  type ForecastResult,
  type ForecastScenarioInput,
  generateCashflowForecast,
} from "@/lib/domain/forecast";
import { getLiquidBalance } from "@/lib/services/accounts";
import { listRecurringItems } from "@/lib/services/recurring";

export function computeUserForecast(
  db: DatabaseSync,
  userId: string,
  options?: {
    horizonMonths?: 3 | 6 | 12;
    scenario?: ForecastScenarioInput;
    referenceDate?: Date;
  }
): ForecastResult {
  const referenceDate = options?.referenceDate ?? new Date();
  const userRow = db
    .prepare("SELECT safety_threshold FROM users WHERE id = ?")
    .get(userId) as { safety_threshold: number } | undefined;

  const safetyThreshold = Number(userRow?.safety_threshold ?? 5_000_000);
  const currentLiquidBalance = getLiquidBalance(db, userId);
  const recurringItems = listRecurringItems(db, userId);

  const lookbackDate = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() - 7, 1)
  )
    .toISOString()
    .slice(0, 10);

  const txRows = db
    .prepare(
      `SELECT type, amount, occurred_at, merchant
       FROM transactions
       WHERE user_id = ? AND type != 'transfer' AND occurred_at >= ?
       ORDER BY occurred_at ASC`
    )
    .all(userId, lookbackDate);

  const historicalTransactions = toPlainRows<ForecastHistoricalTransaction>(txRows).map((t) => ({
    ...t,
    amount: Number(t.amount),
  }));

  return generateCashflowForecast({
    currentLiquidBalance,
    safetyThreshold,
    recurringItems,
    historicalTransactions,
    horizonMonths: options?.horizonMonths ?? 6,
    referenceDate,
    scenario: options?.scenario,
  });
}
