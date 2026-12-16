import type { CategorizationRule, RuleMatchField, RuleMatchType } from "@/types/models";

export interface RuleCandidateTransaction {
  id?: string;
  merchant: string;
  notes?: string;
  type: "income" | "expense" | "transfer";
  amount: number;
}

export interface RuleMatchResult {
  ruleId: string;
  ruleName: string;
  categoryId: string;
}

const MAX_REGEX_LENGTH = 120;
// Detect nested quantifiers that can cause catastrophic backtracking
const UNSAFE_NESTED_QUANTIFIER = /\((?:[^()\\]|\\.)*[+*][^()]*\)[+*?]/;

/**
 * Validates that a user-provided regex pattern is syntactically valid and safe to execute.
 */
export function isSafeRegex(pattern: string): boolean {
  if (!pattern || pattern.length > MAX_REGEX_LENGTH) {
    return false;
  }
  if (UNSAFE_NESTED_QUANTIFIER.test(pattern)) {
    return false;
  }
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

export interface RulePredicateInput {
  match_field: RuleMatchField;
  match_type: RuleMatchType;
  pattern: string;
  tx_type: "income" | "expense" | null;
  min_amount: number | null;
  max_amount: number | null;
  is_active?: number;
}

/**
 * Checks whether a single transaction satisfies a rule's conditions.
 */
export function ruleMatchesTransaction(
  tx: RuleCandidateTransaction,
  rule: RulePredicateInput
): boolean {
  if (rule.is_active !== undefined && rule.is_active !== 1) {
    return false;
  }
  if (tx.type === "transfer") {
    return false;
  }
  if (rule.tx_type && tx.type !== rule.tx_type) {
    return false;
  }
  if (rule.min_amount !== null && tx.amount < rule.min_amount) {
    return false;
  }
  if (rule.max_amount !== null && tx.amount > rule.max_amount) {
    return false;
  }

  const merchant = tx.merchant ?? "";
  const notes = tx.notes ?? "";
  const haystack =
    rule.match_field === "merchant"
      ? merchant
      : rule.match_field === "notes"
        ? notes
        : `${merchant} ${notes}`.trim();

  if (!haystack) {
    return false;
  }

  const pattern = rule.pattern.trim();
  if (!pattern) {
    return false;
  }

  if (rule.match_type === "contains") {
    return haystack.toLowerCase().includes(pattern.toLowerCase());
  }
  if (rule.match_type === "starts_with") {
    return haystack.toLowerCase().startsWith(pattern.toLowerCase());
  }

  if (!isSafeRegex(pattern)) {
    return false;
  }

  try {
    const regex = new RegExp(pattern, "i");
    return regex.test(haystack);
  } catch {
    return false;
  }
}

/**
 * Evaluates active rules in ascending priority order and returns the first match.
 */
export function evaluateRules(
  tx: RuleCandidateTransaction,
  rules: CategorizationRule[]
): RuleMatchResult | null {
  const ordered = [...rules]
    .filter((r) => r.is_active === 1)
    .sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at));

  for (const rule of ordered) {
    if (ruleMatchesTransaction(tx, rule)) {
      return {
        ruleId: rule.id,
        ruleName: rule.name,
        categoryId: rule.category_id,
      };
    }
  }

  return null;
}

/**
 * Counts how many existing transactions match a draft or saved rule.
 */
export function previewRuleMatches(
  transactions: Array<RuleCandidateTransaction & { id: string }>,
  rule: RulePredicateInput
): { matchCount: number; matchedIds: string[] } {
  const matchedIds: string[] = [];
  for (const tx of transactions) {
    if (ruleMatchesTransaction(tx, rule)) {
      matchedIds.push(tx.id);
    }
  }
  return {
    matchCount: matchedIds.length,
    matchedIds,
  };
}
