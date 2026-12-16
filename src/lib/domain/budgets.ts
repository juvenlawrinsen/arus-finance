import type { Budget, BudgetStatus, EvaluatedBudget } from "@/types/models";

export interface BudgetWithCategory extends Budget {
  category_name: string;
  category_color: string;
}

export interface BudgetTransactionInput {
  category_id: string | null;
  type: "income" | "expense" | "transfer";
  amount: number;
  occurred_at: string;
}

function getDaysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();
}

/**
 * Evaluates monthly budgets against expense transactions, computing pacing and status.
 */
export function evaluateBudgets(
  budgets: BudgetWithCategory[],
  transactions: BudgetTransactionInput[],
  month: string,
  referenceDate: Date = new Date()
): EvaluatedBudget[] {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const daysInMonth = getDaysInMonth(year, monthNum - 1);

  const refMonth = `${referenceDate.getUTCFullYear()}-${String(
    referenceDate.getUTCMonth() + 1
  ).padStart(2, "0")}`;

  let elapsedDays = daysInMonth;
  if (month === refMonth) {
    elapsedDays = Math.max(1, referenceDate.getUTCDate());
  } else if (month > refMonth) {
    elapsedDays = 0;
  }

  const spentByCategory = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.category_id) {
      continue;
    }
    if (!tx.occurred_at.startsWith(month)) {
      continue;
    }
    spentByCategory.set(tx.category_id, (spentByCategory.get(tx.category_id) ?? 0) + tx.amount);
  }

  return budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const spent = spentByCategory.get(b.category_id) ?? 0;
      const remaining = b.limit_amount - spent;
      const percentUsed =
        b.limit_amount > 0 ? Math.round((spent / b.limit_amount) * 1000) / 10 : 0;
      const dailyPace = elapsedDays > 0 ? Math.round(spent / elapsedDays) : 0;
      const projectedSpend =
        elapsedDays > 0 ? Math.round((spent / elapsedDays) * daysInMonth) : 0;

      let status: BudgetStatus = "on_track";
      if (spent > b.limit_amount) {
        status = "exceeded";
      } else if (percentUsed >= 85 || (elapsedDays > 0 && projectedSpend > b.limit_amount)) {
        status = "at_risk";
      }

      return {
        ...b,
        spent,
        remaining,
        percentUsed,
        dailyPace,
        projectedSpend,
        status,
      };
    })
    .sort((a, b) => b.percentUsed - a.percentUsed || a.category_name.localeCompare(b.category_name));
}
