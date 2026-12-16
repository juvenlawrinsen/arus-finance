import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows } from "@/db/client";
import { NotFoundError } from "@/lib/api-errors";
import {
  detectRecurringPatterns,
  type RecurringSourceTransaction,
} from "@/lib/domain/recurring";
import type { RecurringCadence, RecurringItem, RecurringSuggestion } from "@/types/models";

function hydrateRecurring(raw: unknown): RecurringItem {
  const row = toPlainRow<RecurringItem>(raw);
  return {
    ...row,
    amount: Number(row.amount),
    is_active: Number(row.is_active),
  };
}

export function listRecurringItems(db: DatabaseSync, userId: string): RecurringItem[] {
  const rows = db
    .prepare(
      `SELECT
         r.*,
         a.name AS account_name,
         c.name AS category_name,
         c.color AS category_color
       FROM recurring_items r
       LEFT JOIN accounts a ON a.id = r.account_id
       LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ?
       ORDER BY r.is_active DESC, r.next_due_date ASC`
    )
    .all(userId);
  return toPlainRows<RecurringItem>(rows).map(hydrateRecurring);
}

export function getRecurringItemById(
  db: DatabaseSync,
  userId: string,
  itemId: string
): RecurringItem {
  const row = db
    .prepare(
      `SELECT
         r.*,
         a.name AS account_name,
         c.name AS category_name,
         c.color AS category_color
       FROM recurring_items r
       LEFT JOIN accounts a ON a.id = r.account_id
       LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ? AND r.id = ?`
    )
    .get(userId, itemId);

  if (!row) {
    throw new NotFoundError("Recurring item not found");
  }
  return hydrateRecurring(row);
}

export function listRecurringAndSuggestions(
  db: DatabaseSync,
  userId: string,
  referenceDate: Date = new Date()
): { items: RecurringItem[]; suggestions: RecurringSuggestion[] } {
  const items = listRecurringItems(db, userId);

  const lookbackDate = new Date(
    Date.UTC(referenceDate.getUTCFullYear() - 1, referenceDate.getUTCMonth(), 1)
  )
    .toISOString()
    .slice(0, 10);

  const txRows = db
    .prepare(
      `SELECT occurred_at, merchant, type, amount, account_id, category_id
       FROM transactions
       WHERE user_id = ? AND type != 'transfer' AND occurred_at >= ?
       ORDER BY occurred_at ASC`
    )
    .all(userId, lookbackDate);

  const txs = toPlainRows<RecurringSourceTransaction>(txRows).map((t) => ({
    ...t,
    amount: Number(t.amount),
  }));

  const suggestions = detectRecurringPatterns(txs, items, referenceDate);
  return { items, suggestions };
}

export function createRecurringItem(
  db: DatabaseSync,
  userId: string,
  input: {
    account_id: string;
    category_id?: string | null;
    merchant: string;
    type: "income" | "expense";
    amount: number;
    cadence: RecurringCadence;
    next_due_date: string;
    notes?: string;
    is_active?: boolean;
  }
): RecurringItem {
  const acc = db
    .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
    .get(input.account_id, userId);
  if (!acc) {
    throw new NotFoundError("Account not found");
  }

  if (input.category_id) {
    const cat = db
      .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
      .get(input.category_id, userId);
    if (!cat) {
      throw new NotFoundError("Category not found");
    }
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO recurring_items (
       id, user_id, account_id, category_id, merchant, type, amount,
       cadence, next_due_date, is_active, notes, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    input.account_id,
    input.category_id ?? null,
    input.merchant,
    input.type,
    input.amount,
    input.cadence,
    input.next_due_date,
    input.is_active === false ? 0 : 1,
    input.notes ?? "",
    createdAt
  );

  return getRecurringItemById(db, userId, id);
}

export function updateRecurringItem(
  db: DatabaseSync,
  userId: string,
  itemId: string,
  input: Partial<{
    account_id: string;
    category_id: string | null;
    merchant: string;
    type: "income" | "expense";
    amount: number;
    cadence: RecurringCadence;
    next_due_date: string;
    notes: string;
    is_active: boolean;
  }>
): RecurringItem {
  const existing = getRecurringItemById(db, userId, itemId);

  if (input.account_id) {
    const acc = db
      .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
      .get(input.account_id, userId);
    if (!acc) {
      throw new NotFoundError("Account not found");
    }
  }
  if (input.category_id) {
    const cat = db
      .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
      .get(input.category_id, userId);
    if (!cat) {
      throw new NotFoundError("Category not found");
    }
  }

  db.prepare(
    `UPDATE recurring_items
     SET account_id = ?, category_id = ?, merchant = ?, type = ?, amount = ?,
         cadence = ?, next_due_date = ?, notes = ?, is_active = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    input.account_id ?? existing.account_id,
    input.category_id === undefined ? existing.category_id : input.category_id,
    input.merchant ?? existing.merchant,
    input.type ?? existing.type,
    input.amount ?? existing.amount,
    input.cadence ?? existing.cadence,
    input.next_due_date ?? existing.next_due_date,
    input.notes ?? existing.notes,
    input.is_active === undefined ? existing.is_active : input.is_active ? 1 : 0,
    itemId,
    userId
  );

  return getRecurringItemById(db, userId, itemId);
}

export function deleteRecurringItem(
  db: DatabaseSync,
  userId: string,
  itemId: string
): void {
  const res = db
    .prepare("DELETE FROM recurring_items WHERE id = ? AND user_id = ?")
    .run(itemId, userId);

  if (res.changes === 0) {
    throw new NotFoundError("Recurring item not found");
  }
}
