import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows, withTransaction } from "@/db/client";
import { NotFoundError } from "@/lib/api-errors";
import { evaluateRules, previewRuleMatches, type RulePredicateInput } from "@/lib/domain/rules";
import type { CategorizationRule, RuleMatchField, RuleMatchType } from "@/types/models";

function hydrateRule(raw: unknown): CategorizationRule {
  const row = toPlainRow<CategorizationRule>(raw);
  return {
    ...row,
    priority: Number(row.priority),
    min_amount: row.min_amount === null ? null : Number(row.min_amount),
    max_amount: row.max_amount === null ? null : Number(row.max_amount),
    is_active: Number(row.is_active),
  };
}

export function listRules(db: DatabaseSync, userId: string): CategorizationRule[] {
  const rows = db
    .prepare(
      `SELECT
         r.*,
         c.name AS category_name,
         c.color AS category_color
       FROM categorization_rules r
       LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ?
       ORDER BY r.priority ASC, r.created_at ASC`
    )
    .all(userId);
  return toPlainRows<CategorizationRule>(rows).map(hydrateRule);
}

export function getRuleById(
  db: DatabaseSync,
  userId: string,
  ruleId: string
): CategorizationRule {
  const row = db
    .prepare(
      `SELECT
         r.*,
         c.name AS category_name,
         c.color AS category_color
       FROM categorization_rules r
       LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ? AND r.id = ?`
    )
    .get(userId, ruleId);

  if (!row) {
    throw new NotFoundError("Rule not found");
  }
  return hydrateRule(row);
}

export function createRule(
  db: DatabaseSync,
  userId: string,
  input: {
    name: string;
    priority: number;
    match_field: RuleMatchField;
    match_type: RuleMatchType;
    pattern: string;
    tx_type: "income" | "expense" | null;
    min_amount: number | null;
    max_amount: number | null;
    category_id: string;
    is_active: boolean;
  }
): CategorizationRule {
  const cat = db
    .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
    .get(input.category_id, userId);
  if (!cat) {
    throw new NotFoundError("Category not found");
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO categorization_rules (
       id, user_id, name, priority, match_field, match_type, pattern,
       tx_type, min_amount, max_amount, category_id, is_active, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    input.name,
    input.priority,
    input.match_field,
    input.match_type,
    input.pattern,
    input.tx_type,
    input.min_amount,
    input.max_amount,
    input.category_id,
    input.is_active ? 1 : 0,
    createdAt
  );

  return getRuleById(db, userId, id);
}

export function updateRule(
  db: DatabaseSync,
  userId: string,
  ruleId: string,
  input: Partial<{
    name: string;
    priority: number;
    match_field: RuleMatchField;
    match_type: RuleMatchType;
    pattern: string;
    tx_type: "income" | "expense" | null;
    min_amount: number | null;
    max_amount: number | null;
    category_id: string;
    is_active: boolean;
  }>
): CategorizationRule {
  const existing = getRuleById(db, userId, ruleId);
  if (input.category_id) {
    const cat = db
      .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
      .get(input.category_id, userId);
    if (!cat) {
      throw new NotFoundError("Category not found");
    }
  }

  db.prepare(
    `UPDATE categorization_rules
     SET name = ?, priority = ?, match_field = ?, match_type = ?, pattern = ?,
         tx_type = ?, min_amount = ?, max_amount = ?, category_id = ?, is_active = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    input.name ?? existing.name,
    input.priority ?? existing.priority,
    input.match_field ?? existing.match_field,
    input.match_type ?? existing.match_type,
    input.pattern ?? existing.pattern,
    input.tx_type === undefined ? existing.tx_type : input.tx_type,
    input.min_amount === undefined ? existing.min_amount : input.min_amount,
    input.max_amount === undefined ? existing.max_amount : input.max_amount,
    input.category_id ?? existing.category_id,
    input.is_active === undefined ? existing.is_active : input.is_active ? 1 : 0,
    ruleId,
    userId
  );

  return getRuleById(db, userId, ruleId);
}

export function deleteRule(db: DatabaseSync, userId: string, ruleId: string): void {
  const res = db
    .prepare("DELETE FROM categorization_rules WHERE id = ? AND user_id = ?")
    .run(ruleId, userId);
  if (res.changes === 0) {
    throw new NotFoundError("Rule not found");
  }
}

export function previewDraftRule(
  db: DatabaseSync,
  userId: string,
  rule: RulePredicateInput
): { matchCount: number; matchedIds: string[] } {
  const rows = db
    .prepare(
      `SELECT id, merchant, notes, type, amount
       FROM transactions
       WHERE user_id = ? AND type != 'transfer'`
    )
    .all(userId) as Array<{
    id: string;
    merchant: string;
    notes: string;
    type: "income" | "expense";
    amount: number;
  }>;

  const txs = toPlainRows<typeof rows[number]>(rows).map((r) => ({
    ...r,
    amount: Number(r.amount),
  }));

  return previewRuleMatches(txs, { ...rule, is_active: 1 });
}

export interface AppliedRuleMatch {
  transactionId: string;
  merchant: string;
  ruleName: string;
  categoryId: string;
  categoryName: string;
}

export function applyRulesToTransactions(
  db: DatabaseSync,
  userId: string,
  options: { scope: "uncategorized" | "all"; dryRun?: boolean }
): { dryRun: boolean; updatedCount: number; matches: AppliedRuleMatch[] } {
  const rules = listRules(db, userId);
  const categories = db
    .prepare("SELECT id, name FROM categories WHERE user_id = ?")
    .all(userId) as Array<{ id: string; name: string }>;
  const categoryNameMap = new Map(categories.map((c) => [String(c.id), String(c.name)]));

  const scopeSql =
    options.scope === "uncategorized"
      ? "user_id = ? AND type != 'transfer' AND category_id IS NULL"
      : "user_id = ? AND type != 'transfer'";

  const txRows = db
    .prepare(`SELECT id, merchant, notes, type, amount, category_id FROM transactions WHERE ${scopeSql}`)
    .all(userId) as Array<{
    id: string;
    merchant: string;
    notes: string;
    type: "income" | "expense";
    amount: number;
    category_id: string | null;
  }>;

  const matches: AppliedRuleMatch[] = [];

  for (const raw of txRows) {
    const tx = toPlainRow<typeof txRows[number]>(raw);
    const hit = evaluateRules(
      {
        id: tx.id,
        merchant: tx.merchant,
        notes: tx.notes,
        type: tx.type,
        amount: Number(tx.amount),
      },
      rules
    );
    if (!hit) {
      continue;
    }
    if (options.scope === "all" && tx.category_id === hit.categoryId) {
      continue;
    }
    matches.push({
      transactionId: tx.id,
      merchant: tx.merchant,
      ruleName: hit.ruleName,
      categoryId: hit.categoryId,
      categoryName: categoryNameMap.get(hit.categoryId) ?? "Category",
    });
  }

  const dryRun = options.dryRun ?? false;
  if (!dryRun && matches.length > 0) {
    const now = new Date().toISOString();
    withTransaction(db, () => {
      const stmt = db.prepare(
        "UPDATE transactions SET category_id = ?, updated_at = ? WHERE id = ? AND user_id = ?"
      );
      for (const m of matches) {
        stmt.run(m.categoryId, now, m.transactionId, userId);
      }
    });
  }

  return {
    dryRun,
    updatedCount: matches.length,
    matches,
  };
}
