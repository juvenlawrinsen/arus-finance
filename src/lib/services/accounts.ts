import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows } from "@/db/client";
import { NotFoundError } from "@/lib/api-errors";
import type { AccountType, AccountWithBalance } from "@/types/models";

export function listAccounts(
  db: DatabaseSync,
  userId: string,
  options?: { includeArchived?: boolean }
): AccountWithBalance[] {
  const includeArchived = options?.includeArchived ?? true;
  const rows = db
    .prepare(
      `SELECT
         a.id, a.user_id, a.name, a.type, a.opening_balance, a.is_liquid, a.is_archived, a.created_at,
         (a.opening_balance + COALESCE(SUM(t.signed_amount), 0)) AS current_balance,
         COUNT(t.id) AS transaction_count
       FROM accounts a
       LEFT JOIN transactions t ON t.account_id = a.id
       WHERE a.user_id = ? ${includeArchived ? "" : "AND a.is_archived = 0"}
       GROUP BY a.id
       ORDER BY a.is_archived ASC, a.created_at ASC`
    )
    .all(userId);

  return toPlainRows<AccountWithBalance>(rows).map((row) => ({
    ...row,
    opening_balance: Number(row.opening_balance),
    is_liquid: Number(row.is_liquid),
    is_archived: Number(row.is_archived),
    current_balance: Number(row.current_balance),
    transaction_count: Number(row.transaction_count),
  }));
}

export function getAccountById(
  db: DatabaseSync,
  userId: string,
  accountId: string
): AccountWithBalance {
  const row = db
    .prepare(
      `SELECT
         a.id, a.user_id, a.name, a.type, a.opening_balance, a.is_liquid, a.is_archived, a.created_at,
         (a.opening_balance + COALESCE(SUM(t.signed_amount), 0)) AS current_balance,
         COUNT(t.id) AS transaction_count
       FROM accounts a
       LEFT JOIN transactions t ON t.account_id = a.id
       WHERE a.user_id = ? AND a.id = ?
       GROUP BY a.id`
    )
    .get(userId, accountId);

  if (!row) {
    throw new NotFoundError("Account not found");
  }

  const plain = toPlainRow<AccountWithBalance>(row);
  return {
    ...plain,
    opening_balance: Number(plain.opening_balance),
    is_liquid: Number(plain.is_liquid),
    is_archived: Number(plain.is_archived),
    current_balance: Number(plain.current_balance),
    transaction_count: Number(plain.transaction_count),
  };
}

export function getLiquidBalance(db: DatabaseSync, userId: string): number {
  const accounts = listAccounts(db, userId, { includeArchived: false });
  return accounts
    .filter((acc) => acc.is_liquid === 1)
    .reduce((sum, acc) => sum + acc.current_balance, 0);
}

export function createAccount(
  db: DatabaseSync,
  userId: string,
  input: {
    name: string;
    type: AccountType;
    opening_balance: number;
    is_liquid?: boolean;
  }
): AccountWithBalance {
  const id = randomUUID();
  const isLiquid =
    input.is_liquid !== undefined ? (input.is_liquid ? 1 : 0) : input.type === "credit" ? 0 : 1;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO accounts (id, user_id, name, type, opening_balance, is_liquid, is_archived, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, input.name, input.type, input.opening_balance, isLiquid, createdAt);

  return getAccountById(db, userId, id);
}

export function updateAccount(
  db: DatabaseSync,
  userId: string,
  accountId: string,
  input: {
    name?: string;
    type?: AccountType;
    opening_balance?: number;
    is_liquid?: boolean;
    is_archived?: boolean;
  }
): AccountWithBalance {
  const existing = getAccountById(db, userId, accountId);

  const nextName = input.name ?? existing.name;
  const nextType = input.type ?? existing.type;
  const nextOpening = input.opening_balance ?? existing.opening_balance;
  const nextLiquid =
    input.is_liquid !== undefined ? (input.is_liquid ? 1 : 0) : existing.is_liquid;
  const nextArchived =
    input.is_archived !== undefined ? (input.is_archived ? 1 : 0) : existing.is_archived;

  db.prepare(
    `UPDATE accounts
     SET name = ?, type = ?, opening_balance = ?, is_liquid = ?, is_archived = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextName, nextType, nextOpening, nextLiquid, nextArchived, accountId, userId);

  return getAccountById(db, userId, accountId);
}

export function deleteAccount(db: DatabaseSync, userId: string, accountId: string): void {
  const result = db
    .prepare("DELETE FROM accounts WHERE id = ? AND user_id = ?")
    .run(accountId, userId);

  if (result.changes === 0) {
    throw new NotFoundError("Account not found");
  }
}
