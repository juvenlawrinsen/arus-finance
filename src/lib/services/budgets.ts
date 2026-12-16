import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows } from "@/db/client";
import { NotFoundError, ValidationError } from "@/lib/api-errors";
import {
  type BudgetTransactionInput,
  type BudgetWithCategory,
  evaluateBudgets,
} from "@/lib/domain/budgets";
import type { EvaluatedBudget } from "@/types/models";

export interface BudgetsSummary {
  month: string;
  budgets: EvaluatedBudget[];
  totalBudgeted: number;
  totalSpent: number;
  totalRemaining: number;
  totalProjected: number;
}

export function listEvaluatedBudgets(
  db: DatabaseSync,
  userId: string,
  month: string,
  referenceDate: Date = new Date()
): BudgetsSummary {
  const budgetRows = db
    .prepare(
      `SELECT b.*, c.name AS category_name, c.color AS category_color
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       WHERE b.user_id = ? AND b.month = ?`
    )
    .all(userId, month);

  const budgets = toPlainRows<BudgetWithCategory>(budgetRows).map((b) => ({
    ...b,
    limit_amount: Number(b.limit_amount),
    rollover: Number(b.rollover),
  }));

  const txRows = db
    .prepare(
      `SELECT category_id, type, amount, occurred_at
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND occurred_at LIKE ?`
    )
    .all(userId, `${month}%`);

  const txs = toPlainRows<BudgetTransactionInput>(txRows).map((t) => ({
    ...t,
    amount: Number(t.amount),
  }));

  const evaluated = evaluateBudgets(budgets, txs, month, referenceDate);
  const totalBudgeted = evaluated.reduce((s, b) => s + b.limit_amount, 0);
  const totalSpent = evaluated.reduce((s, b) => s + b.spent, 0);
  const totalProjected = evaluated.reduce((s, b) => s + b.projectedSpend, 0);

  return {
    month,
    budgets: evaluated,
    totalBudgeted,
    totalSpent,
    totalRemaining: totalBudgeted - totalSpent,
    totalProjected,
  };
}

export function upsertBudget(
  db: DatabaseSync,
  userId: string,
  input: {
    category_id: string;
    month: string;
    limit_amount: number;
    rollover?: boolean;
  }
): EvaluatedBudget {
  const cat = db
    .prepare("SELECT id, kind FROM categories WHERE id = ? AND user_id = ?")
    .get(input.category_id, userId) as { id: string; kind: string } | undefined;

  if (!cat) {
    throw new NotFoundError("Category not found");
  }
  if (cat.kind !== "expense") {
    throw new ValidationError("Budgets can only be assigned to expense categories");
  }

  const existing = db
    .prepare("SELECT id FROM budgets WHERE user_id = ? AND category_id = ? AND month = ?")
    .get(userId, input.category_id, input.month) as { id: string } | undefined;

  const rolloverInt = input.rollover ? 1 : 0;

  if (existing) {
    db.prepare(
      `UPDATE budgets SET limit_amount = ?, rollover = ? WHERE id = ? AND user_id = ?`
    ).run(input.limit_amount, rolloverInt, String(existing.id), userId);
  } else {
    db.prepare(
      `INSERT INTO budgets (id, user_id, category_id, month, limit_amount, rollover, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomUUID(),
      userId,
      input.category_id,
      input.month,
      input.limit_amount,
      rolloverInt,
      new Date().toISOString()
    );
  }

  const summary = listEvaluatedBudgets(db, userId, input.month);
  const match = summary.budgets.find((b) => b.category_id === input.category_id);
  if (!match) {
    throw new NotFoundError("Budget not found after upsert");
  }
  return toPlainRow<EvaluatedBudget>(match);
}

export function deleteBudget(db: DatabaseSync, userId: string, budgetId: string): void {
  const res = db
    .prepare("DELETE FROM budgets WHERE id = ? AND user_id = ?")
    .run(budgetId, userId);

  if (res.changes === 0) {
    throw new NotFoundError("Budget not found");
  }
}
