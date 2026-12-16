import type { DatabaseSync } from "node:sqlite";
import { toPlainRows } from "@/db/client";
import { formatCsv } from "@/lib/domain/csv";
import { formatMoney } from "@/lib/domain/money";
import { listAccounts } from "@/lib/services/accounts";
import { listTransactions, type TransactionFilters } from "@/lib/services/transactions";
import type { AccountWithBalance, CurrencyCode } from "@/types/models";

export interface MonthlyCashflowPoint {
  month: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  savingsRate: number;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  name: string;
  color: string;
  total: number;
  percentage: number;
}

export interface TopMerchantItem {
  merchant: string;
  count: number;
  total: number;
}

export interface ReportsSummary {
  months: number;
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  averageSavingsRate: number;
  monthlySeries: MonthlyCashflowPoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  topMerchants: TopMerchantItem[];
  accounts: AccountWithBalance[];
}

function buildMonthKeys(months: number, referenceDate: Date): string[] {
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() - i, 1)
    );
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

export function getReportsSummary(
  db: DatabaseSync,
  userId: string,
  months: 3 | 6 | 12 = 6,
  referenceDate: Date = new Date()
): ReportsSummary {
  const monthKeys = buildMonthKeys(months, referenceDate);
  const fromDate = `${monthKeys[0]}-01`;

  const txRows = db
    .prepare(
      `SELECT
         t.type,
         t.amount,
         t.occurred_at,
         t.merchant,
         t.category_id,
         COALESCE(c.name, 'Uncategorized') AS category_name,
         COALESCE(c.color, '#7A8C85') AS category_color
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.type != 'transfer' AND t.occurred_at >= ?`
    )
    .all(userId, fromDate);

  const rows = toPlainRows<{
    type: "income" | "expense";
    amount: number;
    occurred_at: string;
    merchant: string;
    category_id: string | null;
    category_name: string;
    category_color: string;
  }>(txRows);

  const monthlyMap = new Map<string, { income: number; expense: number }>();
  for (const key of monthKeys) {
    monthlyMap.set(key, { income: 0, expense: 0 });
  }

  const categoryMap = new Map<
    string,
    { categoryId: string | null; name: string; color: string; total: number }
  >();
  const merchantMap = new Map<string, { merchant: string; count: number; total: number }>();

  let totalIncome = 0;
  let totalExpense = 0;

  for (const raw of rows) {
    const amount = Number(raw.amount);
    const monthKey = raw.occurred_at.slice(0, 7);
    const bucket = monthlyMap.get(monthKey);

    if (raw.type === "income") {
      totalIncome += amount;
      if (bucket) bucket.income += amount;
    } else {
      totalExpense += amount;
      if (bucket) bucket.expense += amount;

      const catKey = raw.category_id ?? "uncategorized";
      const existingCat = categoryMap.get(catKey) ?? {
        categoryId: raw.category_id,
        name: raw.category_name,
        color: raw.category_color,
        total: 0,
      };
      existingCat.total += amount;
      categoryMap.set(catKey, existingCat);

      const mKey = raw.merchant.trim();
      const existingMerchant = merchantMap.get(mKey) ?? {
        merchant: mKey,
        count: 0,
        total: 0,
      };
      existingMerchant.count += 1;
      existingMerchant.total += amount;
      merchantMap.set(mKey, existingMerchant);
    }
  }

  const monthlySeries: MonthlyCashflowPoint[] = monthKeys.map((month) => {
    const b = monthlyMap.get(month) ?? { income: 0, expense: 0 };
    const net = b.income - b.expense;
    const savingsRate =
      b.income > 0 ? Math.round(((b.income - b.expense) / b.income) * 1000) / 10 : 0;
    return {
      month,
      label: formatMonthLabel(month),
      income: b.income,
      expense: b.expense,
      net,
      savingsRate,
    };
  });

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryMap.values())
    .sort((a, b) => b.total - a.total)
    .map((item) => ({
      ...item,
      percentage:
        totalExpense > 0 ? Math.round((item.total / totalExpense) * 1000) / 10 : 0,
    }));

  const topMerchants: TopMerchantItem[] = Array.from(merchantMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  const accounts = listAccounts(db, userId, { includeArchived: false });
  const netCashflow = totalIncome - totalExpense;
  const averageSavingsRate =
    totalIncome > 0 ? Math.round((netCashflow / totalIncome) * 1000) / 10 : 0;

  return {
    months,
    totalIncome,
    totalExpense,
    netCashflow,
    averageSavingsRate,
    monthlySeries,
    categoryBreakdown,
    topMerchants,
    accounts,
  };
}

export function exportTransactionsReport(
  db: DatabaseSync,
  userId: string,
  format: "csv" | "json",
  currency: CurrencyCode,
  filters: TransactionFilters = {}
): { content: string; contentType: string; filename: string } {
  const result = listTransactions(db, userId, {
    ...filters,
    page: 1,
    pageSize: 200,
  });

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    return {
      content: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          currency,
          count: result.items.length,
          transactions: result.items,
        },
        null,
        2
      ),
      contentType: "application/json; charset=utf-8",
      filename: `arus-ledger-${dateStamp}.json`,
    };
  }

  const headers = [
    "Date",
    "Account",
    "Type",
    "Merchant",
    "Category",
    "Signed Amount (Minor)",
    "Formatted Amount",
    "Notes",
  ];
  const csvRows = result.items.map((tx) => [
    tx.occurred_at,
    tx.account_name,
    tx.type,
    tx.merchant,
    tx.category_name ?? "Uncategorized",
    tx.signed_amount,
    formatMoney(tx.signed_amount, currency, { signed: true }),
    tx.notes,
  ]);

  return {
    content: formatCsv(headers, csvRows),
    contentType: "text/csv; charset=utf-8",
    filename: `arus-ledger-${dateStamp}.csv`,
  };
}
