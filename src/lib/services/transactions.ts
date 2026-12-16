import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { toPlainRow, toPlainRows, withTransaction } from "@/db/client";
import { NotFoundError, ValidationError } from "@/lib/api-errors";
import type { TransactionType, TransactionWithRelations } from "@/types/models";

export interface TransactionFilters {
  search?: string;
  accountId?: string;
  categoryId?: string;
  type?: TransactionType;
  from?: string;
  to?: string;
  minAmount?: number;
  maxAmount?: number;
  page?: number;
  pageSize?: number;
}

export interface PaginatedTransactions {
  items: TransactionWithRelations[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function hydrateTxRow(raw: unknown): TransactionWithRelations {
  const row = toPlainRow<TransactionWithRelations>(raw);
  return {
    ...row,
    amount: Number(row.amount),
    signed_amount: Number(row.signed_amount),
  };
}

export function listTransactions(
  db: DatabaseSync,
  userId: string,
  filters: TransactionFilters = {}
): PaginatedTransactions {
  const conditions: string[] = ["t.user_id = ?"];
  const params: SQLInputValue[] = [userId];

  if (filters.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push("(LOWER(t.merchant) LIKE ? OR LOWER(t.notes) LIKE ?)");
    params.push(q, q);
  }
  if (filters.accountId) {
    conditions.push("t.account_id = ?");
    params.push(filters.accountId);
  }
  if (filters.categoryId === "uncategorized") {
    conditions.push("t.category_id IS NULL");
  } else if (filters.categoryId) {
    conditions.push("t.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.type) {
    conditions.push("t.type = ?");
    params.push(filters.type);
  }
  if (filters.from) {
    conditions.push("t.occurred_at >= ?");
    params.push(filters.from);
  }
  if (filters.to) {
    conditions.push("t.occurred_at <= ?");
    params.push(filters.to);
  }
  if (filters.minAmount !== undefined && Number.isFinite(filters.minAmount)) {
    conditions.push("t.amount >= ?");
    params.push(filters.minAmount);
  }
  if (filters.maxAmount !== undefined && Number.isFinite(filters.maxAmount)) {
    conditions.push("t.amount <= ?");
    params.push(filters.maxAmount);
  }

  const whereClause = conditions.join(" AND ");
  const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 25));
  const page = Math.max(1, filters.page ?? 1);
  const offset = (page - 1) * pageSize;

  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM transactions t WHERE ${whereClause}`)
    .get(...params) as { count: number } | undefined;
  const total = Number(countRow?.count ?? 0);

  const rows = db
    .prepare(
      `SELECT
         t.*,
         a.name AS account_name,
         a.type AS account_type,
         c.name AS category_name,
         c.color AS category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE ${whereClause}
       ORDER BY t.occurred_at DESC, t.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset);

  return {
    items: toPlainRows<TransactionWithRelations>(rows).map(hydrateTxRow),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export function getTransactionById(
  db: DatabaseSync,
  userId: string,
  txId: string
): TransactionWithRelations {
  const row = db
    .prepare(
      `SELECT
         t.*,
         a.name AS account_name,
         a.type AS account_type,
         c.name AS category_name,
         c.color AS category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.id = ?`
    )
    .get(userId, txId);

  if (!row) {
    throw new NotFoundError("Transaction not found");
  }
  return hydrateTxRow(row);
}

function assertAccountOwned(db: DatabaseSync, userId: string, accountId: string): void {
  const row = db
    .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
    .get(accountId, userId);
  if (!row) {
    throw new NotFoundError("Account not found");
  }
}

function assertCategoryOwned(db: DatabaseSync, userId: string, categoryId: string): void {
  const row = db
    .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
    .get(categoryId, userId);
  if (!row) {
    throw new NotFoundError("Category not found");
  }
}

export function createTransaction(
  db: DatabaseSync,
  userId: string,
  input: {
    account_id: string;
    to_account_id?: string | null;
    category_id?: string | null;
    type: TransactionType;
    amount: number;
    occurred_at: string;
    merchant: string;
    notes?: string;
  }
): { transaction: TransactionWithRelations; pairedTransaction?: TransactionWithRelations } {
  assertAccountOwned(db, userId, input.account_id);
  if (input.category_id) {
    assertCategoryOwned(db, userId, input.category_id);
  }

  const now = new Date().toISOString();
  const notes = input.notes ?? "";

  if (input.type === "transfer") {
    if (!input.to_account_id) {
      throw new ValidationError("Destination account is required for transfers");
    }
    if (input.to_account_id === input.account_id) {
      throw new ValidationError("Source and destination accounts must be different");
    }
    assertAccountOwned(db, userId, input.to_account_id);

    let categoryId = input.category_id ?? null;
    if (!categoryId) {
      const transferCat = db
        .prepare("SELECT id FROM categories WHERE user_id = ? AND kind = 'transfer' LIMIT 1")
        .get(userId) as { id: string } | undefined;
      categoryId = transferCat ? String(transferCat.id) : null;
    }

    const groupId = randomUUID();
    const debitId = randomUUID();
    const creditId = randomUUID();

    withTransaction(db, () => {
      const stmt = db.prepare(
        `INSERT INTO transactions (
           id, user_id, account_id, category_id, type, amount, signed_amount,
           occurred_at, merchant, notes, transfer_group_id, import_batch_id,
           dedupe_hash, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'transfer', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      );

      stmt.run(
        debitId,
        userId,
        input.account_id,
        categoryId,
        input.amount,
        -input.amount,
        input.occurred_at,
        input.merchant,
        notes,
        groupId,
        now,
        now
      );
      stmt.run(
        creditId,
        userId,
        input.to_account_id!,
        categoryId,
        input.amount,
        input.amount,
        input.occurred_at,
        input.merchant,
        notes,
        groupId,
        now,
        now
      );
    });

    return {
      transaction: getTransactionById(db, userId, debitId),
      pairedTransaction: getTransactionById(db, userId, creditId),
    };
  }

  const id = randomUUID();
  const signedAmount = input.type === "income" ? input.amount : -input.amount;

  db.prepare(
    `INSERT INTO transactions (
       id, user_id, account_id, category_id, type, amount, signed_amount,
       occurred_at, merchant, notes, transfer_group_id, import_batch_id,
       dedupe_hash, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`
  ).run(
    id,
    userId,
    input.account_id,
    input.category_id ?? null,
    input.type,
    input.amount,
    signedAmount,
    input.occurred_at,
    input.merchant,
    notes,
    now,
    now
  );

  return { transaction: getTransactionById(db, userId, id) };
}

export function updateTransaction(
  db: DatabaseSync,
  userId: string,
  txId: string,
  input: {
    account_id?: string;
    category_id?: string | null;
    type?: "income" | "expense";
    amount?: number;
    occurred_at?: string;
    merchant?: string;
    notes?: string;
  }
): TransactionWithRelations {
  const existing = getTransactionById(db, userId, txId);
  const now = new Date().toISOString();

  if (existing.type === "transfer" && existing.transfer_group_id) {
    if (input.type || input.account_id) {
      throw new ValidationError("Cannot change account or type on an existing transfer");
    }
    const nextAmount = input.amount ?? existing.amount;
    const nextDate = input.occurred_at ?? existing.occurred_at;
    const nextMerchant = input.merchant ?? existing.merchant;
    const nextNotes = input.notes ?? existing.notes;

    withTransaction(db, () => {
      db.prepare(
        `UPDATE transactions
         SET amount = ?,
             signed_amount = CASE WHEN signed_amount < 0 THEN -? ELSE ? END,
             occurred_at = ?,
             merchant = ?,
             notes = ?,
             updated_at = ?
         WHERE user_id = ? AND transfer_group_id = ?`
      ).run(
        nextAmount,
        nextAmount,
        nextAmount,
        nextDate,
        nextMerchant,
        nextNotes,
        now,
        userId,
        existing.transfer_group_id
      );
    });

    return getTransactionById(db, userId, txId);
  }

  const nextAccountId = input.account_id ?? existing.account_id;
  if (input.account_id) {
    assertAccountOwned(db, userId, nextAccountId);
  }

  const nextCategoryId =
    input.category_id === undefined ? existing.category_id : input.category_id;
  if (nextCategoryId) {
    assertCategoryOwned(db, userId, nextCategoryId);
  }

  const nextType = input.type ?? (existing.type === "transfer" ? "expense" : existing.type);
  const nextAmount = input.amount ?? existing.amount;
  const nextSigned = nextType === "income" ? nextAmount : -nextAmount;
  const nextDate = input.occurred_at ?? existing.occurred_at;
  const nextMerchant = input.merchant ?? existing.merchant;
  const nextNotes = input.notes ?? existing.notes;

  db.prepare(
    `UPDATE transactions
     SET account_id = ?, category_id = ?, type = ?, amount = ?, signed_amount = ?,
         occurred_at = ?, merchant = ?, notes = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    nextAccountId,
    nextCategoryId,
    nextType,
    nextAmount,
    nextSigned,
    nextDate,
    nextMerchant,
    nextNotes,
    now,
    txId,
    userId
  );

  return getTransactionById(db, userId, txId);
}

export function deleteTransaction(
  db: DatabaseSync,
  userId: string,
  txId: string
): { deletedCount: number } {
  const existing = getTransactionById(db, userId, txId);

  return withTransaction(db, () => {
    if (existing.transfer_group_id) {
      const res = db
        .prepare("DELETE FROM transactions WHERE user_id = ? AND transfer_group_id = ?")
        .run(userId, existing.transfer_group_id);
      return { deletedCount: Number(res.changes) };
    }
    const res = db
      .prepare("DELETE FROM transactions WHERE user_id = ? AND id = ?")
      .run(userId, txId);
    return { deletedCount: Number(res.changes) };
  });
}

export function bulkTransactions(
  db: DatabaseSync,
  userId: string,
  input:
    | { action: "delete"; ids: string[] }
    | { action: "recategorize"; ids: string[]; category_id: string | null }
): { affectedCount: number } {
  if (input.ids.length === 0) {
    return { affectedCount: 0 };
  }

  if (input.action === "recategorize") {
    if (input.category_id) {
      assertCategoryOwned(db, userId, input.category_id);
    }
    const now = new Date().toISOString();
    return withTransaction(db, () => {
      const placeholders = input.ids.map(() => "?").join(",");
      const res = db
        .prepare(
          `UPDATE transactions
           SET category_id = ?, updated_at = ?
           WHERE user_id = ? AND type != 'transfer' AND id IN (${placeholders})`
        )
        .run(input.category_id, now, userId, ...input.ids);
      return { affectedCount: Number(res.changes) };
    });
  }

  return withTransaction(db, () => {
    const placeholders = input.ids.map(() => "?").join(",");
    const groupRows = db
      .prepare(
        `SELECT DISTINCT transfer_group_id
         FROM transactions
         WHERE user_id = ? AND transfer_group_id IS NOT NULL AND id IN (${placeholders})`
      )
      .all(userId, ...input.ids) as Array<{ transfer_group_id: string }>;

    let totalDeleted = 0;
    const directRes = db
      .prepare(`DELETE FROM transactions WHERE user_id = ? AND id IN (${placeholders})`)
      .run(userId, ...input.ids);
    totalDeleted += Number(directRes.changes);

    if (groupRows.length > 0) {
      const groupIds = groupRows.map((g) => String(g.transfer_group_id));
      const gPlaceholders = groupIds.map(() => "?").join(",");
      const pairRes = db
        .prepare(
          `DELETE FROM transactions WHERE user_id = ? AND transfer_group_id IN (${gPlaceholders})`
        )
        .run(userId, ...groupIds);
      totalDeleted += Number(pairRes.changes);
    }

    return { affectedCount: totalDeleted };
  });
}
