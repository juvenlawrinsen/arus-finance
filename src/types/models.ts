export type CurrencyCode = "IDR" | "USD" | "EUR";

export type AccountType = "checking" | "savings" | "ewallet" | "credit" | "investment";
export type CategoryKind = "income" | "expense" | "transfer";
export type TransactionType = "income" | "expense" | "transfer";
export type RuleMatchField = "merchant" | "notes" | "any";
export type RuleMatchType = "contains" | "starts_with" | "regex";
export type RecurringCadence = "weekly" | "biweekly" | "monthly" | "yearly";
export type BudgetStatus = "on_track" | "at_risk" | "exceeded";

export interface User {
  id: string;
  email: string;
  name: string;
  currency: CurrencyCode;
  safety_threshold: number;
  created_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  opening_balance: number;
  is_liquid: number;
  is_archived: number;
  created_at: string;
}

export interface AccountWithBalance extends Account {
  current_balance: number;
  transaction_count: number;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  type: TransactionType;
  amount: number;
  signed_amount: number;
  occurred_at: string;
  merchant: string;
  notes: string;
  transfer_group_id: string | null;
  import_batch_id: string | null;
  dedupe_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionWithRelations extends Transaction {
  account_name: string;
  account_type: AccountType;
  category_name: string | null;
  category_color: string | null;
}

export interface CategorizationRule {
  id: string;
  user_id: string;
  name: string;
  priority: number;
  match_field: RuleMatchField;
  match_type: RuleMatchType;
  pattern: string;
  tx_type: "income" | "expense" | null;
  min_amount: number | null;
  max_amount: number | null;
  category_id: string;
  category_name?: string | null;
  category_color?: string | null;
  is_active: number;
  created_at: string;
}

export interface Budget {
  id: string;
  user_id: string;
  category_id: string;
  month: string;
  limit_amount: number;
  rollover: number;
  created_at: string;
}

export interface EvaluatedBudget extends Budget {
  category_name: string;
  category_color: string;
  spent: number;
  remaining: number;
  percentUsed: number;
  dailyPace: number;
  projectedSpend: number;
  status: BudgetStatus;
}

export interface RecurringItem {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  merchant: string;
  type: "income" | "expense";
  amount: number;
  cadence: RecurringCadence;
  next_due_date: string;
  is_active: number;
  notes: string;
  created_at: string;
  account_name?: string | null;
  category_name?: string | null;
  category_color?: string | null;
}

export interface RecurringSuggestion {
  normalizedMerchant: string;
  merchant: string;
  type: "income" | "expense";
  cadence: RecurringCadence;
  averageAmount: number;
  nextDueDate: string;
  confidence: number;
  occurrenceCount: number;
  accountId: string;
  categoryId: string | null;
}

export interface ImportBatch {
  id: string;
  user_id: string;
  filename: string;
  total_rows: number;
  imported_rows: number;
  skipped_rows: number;
  created_at: string;
}
