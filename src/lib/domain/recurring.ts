import type {
  RecurringCadence,
  RecurringItem,
  RecurringSuggestion,
  TransactionType,
} from "@/types/models";

export interface RecurringSourceTransaction {
  occurred_at: string;
  merchant: string;
  type: TransactionType;
  amount: number;
  account_id: string;
  category_id: string | null;
}

/**
 * Normalizes a merchant name by stripping store numbers, trailing IDs, and punctuation.
 */
export function normalizeMerchant(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/[#*]\s*\d+/g, " ")
    .replace(/\b(store|branch|outlet|pos|id)\s*\d+\b/gi, " ")
    .replace(/[\s\-_/]+\d{2,}$/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseIsoUtc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatUtcDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addCadenceStep(iso: string, cadence: RecurringCadence): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (cadence === "weekly") {
    return formatUtcDate(Date.UTC(y, m - 1, d + 7));
  }
  if (cadence === "biweekly") {
    return formatUtcDate(Date.UTC(y, m - 1, d + 14));
  }
  if (cadence === "monthly") {
    const nextMonth = new Date(Date.UTC(y, m, 1));
    const lastDay = new Date(
      Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 0)
    ).getUTCDate();
    return formatUtcDate(
      Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), Math.min(d, lastDay))
    );
  }
  const nextYear = new Date(Date.UTC(y + 1, m - 1, 1));
  const lastDay = new Date(
    Date.UTC(nextYear.getUTCFullYear(), nextYear.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return formatUtcDate(Date.UTC(y + 1, m - 1, Math.min(d, lastDay)));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function classifyCadence(medianDays: number): RecurringCadence | null {
  if (medianDays >= 6 && medianDays <= 8) return "weekly";
  if (medianDays >= 12 && medianDays <= 16) return "biweekly";
  if (medianDays >= 26 && medianDays <= 34) return "monthly";
  if (medianDays >= 350 && medianDays <= 380) return "yearly";
  return null;
}

function advanceDueDate(lastOccurredAt: string, cadence: RecurringCadence, referenceIso: string): string {
  let cursor = addCadenceStep(lastOccurredAt, cadence);
  let guard = 0;
  while (cursor < referenceIso && guard < 120) {
    cursor = addCadenceStep(cursor, cadence);
    guard++;
  }
  return cursor;
}

/**
 * Detects unconfirmed recurring income/expense patterns from historical transactions.
 */
export function detectRecurringPatterns(
  transactions: RecurringSourceTransaction[],
  existingRecurring: Pick<RecurringItem, "merchant" | "type" | "is_active">[],
  referenceDate: Date = new Date()
): RecurringSuggestion[] {
  const existingKeys = new Set(
    existingRecurring
      .filter((item) => item.is_active === 1)
      .map((item) => `${normalizeMerchant(item.merchant)}|${item.type}`)
  );

  const groups = new Map<string, RecurringSourceTransaction[]>();
  for (const tx of transactions) {
    if (tx.type === "transfer") {
      continue;
    }
    const norm = normalizeMerchant(tx.merchant);
    if (!norm) {
      continue;
    }
    const key = `${norm}|${tx.type}`;
    if (existingKeys.has(key)) {
      continue;
    }
    const list = groups.get(key) ?? [];
    list.push(tx);
    groups.set(key, list);
  }

  const refIso = formatUtcDate(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate())
  );

  const suggestions: RecurringSuggestion[] = [];

  for (const [key, items] of groups.entries()) {
    const [normalizedMerchant, txType] = key.split("|") as [string, "income" | "expense"];
    const ordered = [...items].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

    const intervals: number[] = [];
    for (let i = 1; i < ordered.length; i++) {
      const diffDays = Math.round(
        (parseIsoUtc(ordered[i].occurred_at) - parseIsoUtc(ordered[i - 1].occurred_at)) /
          (24 * 60 * 60 * 1000)
      );
      if (diffDays > 0) {
        intervals.push(diffDays);
      }
    }

    if (intervals.length === 0) {
      continue;
    }

    const medInterval = median(intervals);
    const cadence = classifyCadence(medInterval);
    if (!cadence) {
      continue;
    }

    const minOccurrences = cadence === "yearly" ? 2 : 3;
    if (ordered.length < minOccurrences) {
      continue;
    }

    const amounts = ordered.map((item) => item.amount);
    const mean = amounts.reduce((sum, a) => sum + a, 0) / amounts.length;
    if (mean <= 0) {
      continue;
    }

    const variance =
      amounts.reduce((sum, a) => sum + (a - mean) ** 2, 0) / amounts.length;
    const cv = Math.sqrt(variance) / mean;
    if (cv > 0.2) {
      continue;
    }

    const latest = ordered[ordered.length - 1];
    const nextDueDate = advanceDueDate(latest.occurred_at, cadence, refIso);

    const occurrenceBonus = Math.min(0.2, (ordered.length - minOccurrences) * 0.05);
    const consistencyBonus = Math.max(0, (0.2 - cv) * 1.15);
    const confidence = Math.min(0.98, Math.max(0.5, Number((0.55 + occurrenceBonus + consistencyBonus).toFixed(2))));

    suggestions.push({
      normalizedMerchant,
      merchant: latest.merchant,
      type: txType,
      cadence,
      averageAmount: Math.round(mean),
      nextDueDate,
      confidence,
      occurrenceCount: ordered.length,
      accountId: latest.account_id,
      categoryId: latest.category_id,
    });
  }

  return suggestions.sort(
    (a, b) => b.confidence - a.confidence || b.averageAmount - a.averageAmount
  );
}
