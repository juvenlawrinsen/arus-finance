import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "@/db/client";
import { ensureDefaultCategories, hashPassword } from "@/lib/auth";
import { computeDedupeHash } from "@/lib/domain/csv";
import type { RecurringCadence, TransactionType } from "@/types/models";

export const DEMO_USER_EMAIL = "demo@arus.app";
export const DEMO_USER_PASSWORD = "DemoPass123!";

function formatDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthDate(base: Date, monthOffset: number, day: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthOffset, 1));
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(Math.max(1, day), lastDay);
  return formatDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), clamped)));
}

function formatMonth(base: Date, monthOffset: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthOffset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function addDaysIso(base: Date, days: number): string {
  const d = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  return formatDate(d);
}

export interface SeedResult {
  userId: string;
  seeded: boolean;
}

/**
 * Idempotently seeds the demo workspace with realistic accounts, categories,
 * ~165 transactions across 6 months, rules, budgets, and recurring commitments.
 */
export function seedDemoUser(db: DatabaseSync, referenceDate: Date = new Date()): SeedResult {
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(DEMO_USER_EMAIL) as { id: string } | undefined;

  if (existing) {
    return { userId: String(existing.id), seeded: false };
  }

  const userId = randomUUID();
  const nowIso = referenceDate.toISOString();

  const bcaId = randomUUID();
  const gopayId = randomUUID();
  const bibitId = randomUUID();
  const mandiriId = randomUUID();

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, currency, safety_threshold, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      DEMO_USER_EMAIL,
      "Demo Workspace",
      hashPassword(DEMO_USER_PASSWORD),
      "IDR",
      5_000_000,
      nowIso
    );

    const insertAccount = db.prepare(
      `INSERT INTO accounts (id, user_id, name, type, opening_balance, is_liquid, is_archived, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    );

    insertAccount.run(bcaId, userId, "BCA Checking", "checking", 14_500_000, 1, nowIso);
    insertAccount.run(gopayId, userId, "GoPay E-Wallet", "ewallet", 2_250_000, 1, nowIso);
    insertAccount.run(bibitId, userId, "Bibit Savings", "savings", 28_000_000, 1, nowIso);
    insertAccount.run(mandiriId, userId, "Mandiri Credit", "credit", -1_800_000, 0, nowIso);
  });

  ensureDefaultCategories(db, userId);

  const catRows = db
    .prepare("SELECT id, name FROM categories WHERE user_id = ?")
    .all(userId) as Array<{ id: string; name: string }>;
  const categoryMap = new Map<string, string>(
    catRows.map((row) => [String(row.name), String(row.id)])
  );

  const cat = (name: string): string => {
    const id = categoryMap.get(name);
    if (!id) {
      throw new Error(`Missing seeded category: ${name}`);
    }
    return id;
  };

  withTransaction(db, () => {
    const insertTx = db.prepare(
      `INSERT INTO transactions (
         id, user_id, account_id, category_id, type, amount, signed_amount,
         occurred_at, merchant, notes, transfer_group_id, import_batch_id,
         dedupe_hash, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
    );

    const addTx = (params: {
      accountId: string;
      categoryName: string;
      type: TransactionType;
      amount: number;
      occurredAt: string;
      merchant: string;
      notes?: string;
      transferGroupId?: string | null;
      withDedupe?: boolean;
    }) => {
      const signedAmount = params.type === "income" ? params.amount : -params.amount;
      const dedupeHash = params.withDedupe
        ? computeDedupeHash({
            accountId: params.accountId,
            occurredAt: params.occurredAt,
            signedAmount,
            merchant: params.merchant,
          })
        : null;

      insertTx.run(
        randomUUID(),
        userId,
        params.accountId,
        cat(params.categoryName),
        params.type,
        params.amount,
        signedAmount,
        params.occurredAt,
        params.merchant,
        params.notes ?? "",
        params.transferGroupId ?? null,
        dedupeHash,
        nowIso,
        nowIso
      );
    };

    const addTransfer = (params: {
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      occurredAt: string;
      merchant: string;
      notes: string;
    }) => {
      const groupId = randomUUID();
      insertTx.run(
        randomUUID(),
        userId,
        params.fromAccountId,
        cat("Account Transfer"),
        "transfer",
        params.amount,
        -params.amount,
        params.occurredAt,
        params.merchant,
        params.notes,
        groupId,
        null,
        nowIso,
        nowIso
      );
      insertTx.run(
        randomUUID(),
        userId,
        params.toAccountId,
        cat("Account Transfer"),
        "transfer",
        params.amount,
        params.amount,
        params.occurredAt,
        params.merchant,
        params.notes,
        groupId,
        null,
        nowIso,
        nowIso
      );
    };

    const refDay = referenceDate.getUTCDate();
    const todayIso = formatDate(referenceDate);

    // 5 exact overlap transactions on BCA Checking matching examples/sample-bank-statement.csv
    const sampleOverlaps = [
      {
        occurredAt: "2026-11-05",
        merchant: "Superindo Supermarket",
        amount: 485_000,
        type: "expense" as const,
        categoryName: "Groceries",
        notes: "Weekly groceries",
      },
      {
        occurredAt: "2026-11-10",
        merchant: "PLN Electricity",
        amount: 620_000,
        type: "expense" as const,
        categoryName: "Utilities & Internet",
        notes: "Monthly electricity bill",
      },
      {
        occurredAt: "2026-11-14",
        merchant: "Spotify Premium",
        amount: 54_990,
        type: "expense" as const,
        categoryName: "Subscriptions",
        notes: "Monthly music subscription",
      },
      {
        occurredAt: "2026-11-19",
        merchant: "Biznet Home Fiber",
        amount: 375_000,
        type: "expense" as const,
        categoryName: "Utilities & Internet",
        notes: "Home fiber internet",
      },
      {
        occurredAt: "2026-11-25",
        merchant: "PT Teknologi Nusantara",
        amount: 18_500_000,
        type: "income" as const,
        categoryName: "Salary",
        notes: "November monthly salary",
      },
    ];

    const overlapSet = new Set(
      sampleOverlaps.map((o) => `${o.occurredAt}|${o.merchant}`)
    );

    for (const item of sampleOverlaps) {
      addTx({
        accountId: bcaId,
        categoryName: item.categoryName,
        type: item.type,
        amount: item.amount,
        occurredAt: item.occurredAt,
        merchant: item.merchant,
        notes: item.notes,
        withDedupe: true,
      });
    }

    // 6 months of realistic monthly history (offsets -5 .. 0)
    const offsets = [-5, -4, -3, -2, -1, 0];
    for (const offset of offsets) {
      const capDay = (targetDay: number): string | null => {
        const candidate = monthDate(referenceDate, offset, targetDay);
        if (offset === 0 && candidate > todayIso) {
          return null;
        }
        return candidate;
      };

      const maybeAdd = (
        targetDay: number,
        params: Omit<Parameters<typeof addTx>[0], "occurredAt">
      ) => {
        const date = capDay(targetDay);
        if (!date) return;
        if (overlapSet.has(`${date}|${params.merchant}`)) return;
        addTx({ ...params, occurredAt: date });
      };

      // Salary (25th)
      maybeAdd(25, {
        accountId: bcaId,
        categoryName: "Salary",
        type: "income",
        amount: 18_500_000,
        merchant: "PT Teknologi Nusantara",
        notes: "Monthly payroll",
      });

      // Freelance sprint every other month + current month
      if (offset === -4 || offset === -2 || offset === 0) {
        maybeAdd(2, {
          accountId: bcaId,
          categoryName: "Freelance",
          type: "income",
          amount: 3_600_000 + Math.abs(offset) * 150_000,
          merchant: "Studio North Freelance",
          notes: "Advisory sprint payout",
        });
      }

      // Investment yield (12th)
      maybeAdd(12, {
        accountId: bibitId,
        categoryName: "Investment Return",
        type: "income",
        amount: 340_000 + (5 + offset) * 25_000,
        merchant: "Bibit Money Market Yield",
        notes: "Monthly portfolio return",
      });

      // Housing & Rent (1st)
      maybeAdd(1, {
        accountId: bcaId,
        categoryName: "Housing & Rent",
        type: "expense",
        amount: 4_500_000,
        merchant: "Kost Menteng Residence",
        notes: "Monthly apartment rent",
      });

      // Utilities (10th & 19th)
      maybeAdd(10, {
        accountId: bcaId,
        categoryName: "Utilities & Internet",
        type: "expense",
        amount: 620_000,
        merchant: "PLN Electricity",
        notes: "Monthly power bill",
      });
      maybeAdd(19, {
        accountId: bcaId,
        categoryName: "Utilities & Internet",
        type: "expense",
        amount: 375_000,
        merchant: "Biznet Home Fiber",
        notes: "Fiber internet",
      });

      // Confirmed Subscriptions (14th & 22nd)
      maybeAdd(14, {
        accountId: bcaId,
        categoryName: "Subscriptions",
        type: "expense",
        amount: 54_990,
        merchant: "Spotify Premium",
        notes: "Music subscription",
      });
      maybeAdd(22, {
        accountId: gopayId,
        categoryName: "Subscriptions",
        type: "expense",
        amount: 186_000,
        merchant: "Netflix Family",
        notes: "Streaming plan",
      });

      // Unconfirmed recurring patterns (detected automatically on /forecast!)
      maybeAdd(8, {
        accountId: mandiriId,
        categoryName: "Subscriptions",
        type: "expense",
        amount: 349_000,
        merchant: "Adobe Creative Cloud",
        notes: "Design software suite",
      });
      maybeAdd(16, {
        accountId: bcaId,
        categoryName: "Health & Personal",
        type: "expense",
        amount: 650_000,
        merchant: "Celebrity Fitness",
        notes: "Monthly gym membership",
      });

      // Groceries (4 weekly trips)
      const groceryMerchants = [
        { day: 2, merchant: "Superindo Supermarket", amount: 465_000 },
        { day: 9, merchant: "Indomaret Kemang", amount: 185_000 },
        { day: 16, merchant: "Ranch Market", amount: 540_000 },
        { day: 23, merchant: "Superindo Supermarket", amount: 495_000 },
      ];
      for (const g of groceryMerchants) {
        maybeAdd(g.day, {
          accountId: g.day % 2 === 0 ? bcaId : gopayId,
          categoryName: "Groceries",
          type: "expense",
          amount: g.amount + (offset === 0 ? 140_000 : 0),
          merchant: g.merchant,
          notes: "Household groceries",
        });
      }

      // Dining & Coffee (6 entries/month)
      const diningMerchants = [
        { day: 1, merchant: "Kopi Kenangan", amount: 48_000 },
        { day: 5, merchant: "Bakmi GM", amount: 125_000 },
        { day: 11, merchant: "Fore Coffee", amount: 52_000 },
        { day: 15, merchant: "Sushi Tei Senopati", amount: 345_000 },
        { day: 20, merchant: "Kopi Tuku", amount: 42_000 },
        { day: 26, merchant: "Union Bistro", amount: 390_000 },
      ];
      for (const d of diningMerchants) {
        maybeAdd(d.day, {
          accountId: d.day % 3 === 0 ? mandiriId : gopayId,
          categoryName: "Dining & Coffee",
          type: "expense",
          amount: d.amount + (offset === 0 ? 85_000 : 0),
          merchant: d.merchant,
          notes: "Meals & coffee",
        });
      }

      // Transport (5 entries/month)
      const transportEntries = [
        { day: 2, merchant: "Gojek Ride", amount: 42_000 },
        { day: 7, merchant: "MRT Jakarta Topup", amount: 100_000 },
        { day: 13, merchant: "GrabCar", amount: 78_000 },
        { day: 18, merchant: "Shell Fuel Station", amount: 310_000 },
        { day: 24, merchant: "Gojek Ride", amount: 46_000 },
      ];
      for (const t of transportEntries) {
        maybeAdd(t.day, {
          accountId: gopayId,
          categoryName: "Transport",
          type: "expense",
          amount: t.amount,
          merchant: t.merchant,
          notes: "Daily commute",
        });
      }

      // Health & Shopping
      maybeAdd(13, {
        accountId: mandiriId,
        categoryName: "Health & Personal",
        type: "expense",
        amount: 215_000,
        merchant: "Apotek Guardian",
        notes: "Pharmacy & vitamins",
      });

      maybeAdd(2, {
        accountId: mandiriId,
        categoryName: "Shopping",
        type: "expense",
        amount: offset === 0 ? 1_650_000 : 680_000,
        merchant: "Tokopedia Marketplace",
        notes: offset === 0 ? "Ergonomic desk chair" : "Home supplies",
      });

      // Paired transfers: savings contribution (27th) & e-wallet topup (3rd)
      const topupDate = capDay(3);
      if (topupDate) {
        addTransfer({
          fromAccountId: bcaId,
          toAccountId: gopayId,
          amount: 1_500_000,
          occurredAt: topupDate,
          merchant: "GoPay Wallet Top-Up",
          notes: "Monthly e-wallet allowance",
        });
      }

      const savingsDate = capDay(27);
      if (savingsDate) {
        addTransfer({
          fromAccountId: bcaId,
          toAccountId: bibitId,
          amount: 3_500_000,
          occurredAt: savingsDate,
          merchant: "Bibit Monthly Auto-Save",
          notes: "Automated emergency reserve",
        });
      }

      // Extra current-month activity early in month so budgets show realistic pacing even on day 2
      if (offset === 0 && refDay <= 5) {
        addTx({
          accountId: gopayId,
          categoryName: "Dining & Coffee",
          type: "expense",
          amount: 720_000,
          occurredAt: todayIso,
          merchant: "Osteria Gia",
          notes: "Team dinner",
        });
        addTx({
          accountId: bcaId,
          categoryName: "Groceries",
          type: "expense",
          amount: 1_150_000,
          occurredAt: todayIso,
          merchant: "GrandLucky Superstore",
          notes: "Monthly pantry restock",
        });
      }
    }

    // 6 Auto-Categorization Rules
    const insertRule = db.prepare(
      `INSERT INTO categorization_rules (
         id, user_id, name, priority, match_field, match_type, pattern,
         tx_type, min_amount, max_amount, category_id, is_active, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );

    insertRule.run(
      randomUUID(),
      userId,
      "Ride-hailing & fuel",
      10,
      "merchant",
      "regex",
      "^(Gojek|Grab|Shell|MRT)",
      "expense",
      null,
      null,
      cat("Transport"),
      nowIso
    );
    insertRule.run(
      randomUUID(),
      userId,
      "Supermarkets & minimarts",
      20,
      "merchant",
      "regex",
      "(Superindo|Indomaret|Ranch Market|GrandLucky)",
      "expense",
      null,
      null,
      cat("Groceries"),
      nowIso
    );
    insertRule.run(
      randomUUID(),
      userId,
      "Coffee shops",
      30,
      "merchant",
      "contains",
      "kopi",
      "expense",
      null,
      null,
      cat("Dining & Coffee"),
      nowIso
    );
    insertRule.run(
      randomUUID(),
      userId,
      "Fore & cafes",
      35,
      "merchant",
      "starts_with",
      "Fore Coffee",
      "expense",
      null,
      null,
      cat("Dining & Coffee"),
      nowIso
    );
    insertRule.run(
      randomUUID(),
      userId,
      "Streaming & software subscriptions",
      40,
      "merchant",
      "regex",
      "(Spotify|Netflix|Adobe)",
      "expense",
      null,
      null,
      cat("Subscriptions"),
      nowIso
    );
    insertRule.run(
      randomUUID(),
      userId,
      "Utilities & internet",
      50,
      "merchant",
      "regex",
      "(PLN|Biznet)",
      "expense",
      null,
      null,
      cat("Utilities & Internet"),
      nowIso
    );

    // Current & previous month budgets
    const currentMonth = formatMonth(referenceDate, 0);
    const prevMonth = formatMonth(referenceDate, -1);
    const insertBudget = db.prepare(
      `INSERT INTO budgets (id, user_id, category_id, month, limit_amount, rollover, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    );

    const budgetTemplates = [
      { categoryName: "Housing & Rent", limit: 4_500_000 },
      { categoryName: "Groceries", limit: 2_200_000 },
      { categoryName: "Dining & Coffee", limit: 1_200_000 },
      { categoryName: "Transport", limit: 700_000 },
      { categoryName: "Utilities & Internet", limit: 1_100_000 },
      { categoryName: "Shopping", limit: 1_000_000 },
    ];

    for (const month of [prevMonth, currentMonth]) {
      for (const b of budgetTemplates) {
        insertBudget.run(randomUUID(), userId, cat(b.categoryName), month, b.limit, nowIso);
      }
    }

    // 6 Confirmed Recurring Items
    const insertRecurring = db.prepare(
      `INSERT INTO recurring_items (
         id, user_id, account_id, category_id, merchant, type, amount,
         cadence, next_due_date, is_active, notes, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );

    const recurringSeeds: Array<{
      accountId: string;
      categoryName: string;
      merchant: string;
      type: "income" | "expense";
      amount: number;
      cadence: RecurringCadence;
      daysAhead: number;
      notes: string;
    }> = [
      {
        accountId: bcaId,
        categoryName: "Salary",
        merchant: "PT Teknologi Nusantara",
        type: "income",
        amount: 18_500_000,
        cadence: "monthly",
        daysAhead: 23,
        notes: "Primary monthly salary",
      },
      {
        accountId: bcaId,
        categoryName: "Housing & Rent",
        merchant: "Kost Menteng Residence",
        type: "expense",
        amount: 4_500_000,
        cadence: "monthly",
        daysAhead: 29,
        notes: "Monthly apartment lease",
      },
      {
        accountId: bcaId,
        categoryName: "Utilities & Internet",
        merchant: "PLN Electricity",
        type: "expense",
        amount: 620_000,
        cadence: "monthly",
        daysAhead: 8,
        notes: "Monthly electric utility",
      },
      {
        accountId: bcaId,
        categoryName: "Utilities & Internet",
        merchant: "Biznet Home Fiber",
        type: "expense",
        amount: 375_000,
        cadence: "monthly",
        daysAhead: 17,
        notes: "Home fiber broadband",
      },
      {
        accountId: bcaId,
        categoryName: "Subscriptions",
        merchant: "Spotify Premium",
        type: "expense",
        amount: 54_990,
        cadence: "monthly",
        daysAhead: 12,
        notes: "Music streaming",
      },
      {
        accountId: gopayId,
        categoryName: "Subscriptions",
        merchant: "Netflix Family",
        type: "expense",
        amount: 186_000,
        cadence: "monthly",
        daysAhead: 20,
        notes: "Video streaming",
      },
    ];

    for (const r of recurringSeeds) {
      insertRecurring.run(
        randomUUID(),
        userId,
        r.accountId,
        cat(r.categoryName),
        r.merchant,
        r.type,
        r.amount,
        r.cadence,
        addDaysIso(referenceDate, r.daysAhead),
        r.notes,
        nowIso
      );
    }
  });

  return { userId, seeded: true };
}
