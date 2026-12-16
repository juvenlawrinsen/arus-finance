import { z } from "zod";
import { isSafeRegex } from "@/lib/domain/rules";

export const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
export const monthRegex = /^\d{4}-\d{2}$/;

export const currencySchema = z.enum(["IDR", "USD", "EUR"]);
export const accountTypeSchema = z.enum([
  "checking",
  "savings",
  "ewallet",
  "credit",
  "investment",
]);

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Valid email address is required").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  currency: currencySchema.optional().default("IDR"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  password: z.string().min(1, "Password is required"),
});

export const settingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  currency: currencySchema.optional(),
  safety_threshold: z.number().int().min(0).max(1_000_000_000_000).optional(),
});

export const accountCreateSchema = z.object({
  name: z.string().trim().min(1, "Account name is required").max(80),
  type: accountTypeSchema,
  opening_balance: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).default(0),
  is_liquid: z.boolean().optional(),
});

export const accountUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  type: accountTypeSchema.optional(),
  opening_balance: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).optional(),
  is_liquid: z.boolean().optional(),
  is_archived: z.boolean().optional(),
});

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(60),
  kind: z.enum(["income", "expense", "transfer"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code"),
  icon: z.string().trim().min(1).max(40).default("tag"),
});

export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
});

export const transactionCreateSchema = z
  .object({
    account_id: z.string().min(1, "Source account is required"),
    to_account_id: z.string().min(1).optional().nullable(),
    category_id: z.string().min(1).optional().nullable(),
    type: z.enum(["income", "expense", "transfer"]),
    amount: z.number().int().positive("Amount must be greater than zero"),
    occurred_at: z.string().regex(isoDateRegex, "Date must be YYYY-MM-DD"),
    merchant: z.string().trim().min(1, "Merchant or description is required").max(140),
    notes: z.string().trim().max(500).optional().default(""),
  })
  .superRefine((val, ctx) => {
    if (val.type === "transfer") {
      if (!val.to_account_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["to_account_id"],
          message: "Destination account is required for transfers",
        });
      } else if (val.to_account_id === val.account_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["to_account_id"],
          message: "Source and destination accounts must be different",
        });
      }
    }
  });

export const transactionUpdateSchema = z.object({
  account_id: z.string().min(1).optional(),
  category_id: z.string().min(1).nullable().optional(),
  type: z.enum(["income", "expense"]).optional(),
  amount: z.number().int().positive("Amount must be greater than zero").optional(),
  occurred_at: z.string().regex(isoDateRegex, "Date must be YYYY-MM-DD").optional(),
  merchant: z.string().trim().min(1).max(140).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const transactionBulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delete"),
    ids: z.array(z.string().min(1)).min(1).max(200),
  }),
  z.object({
    action: z.literal("recategorize"),
    ids: z.array(z.string().min(1)).min(1).max(200),
    category_id: z.string().min(1).nullable(),
  }),
]);

export const importColumnMappingSchema = z.object({
  date: z.number().int().min(0).nullable(),
  merchant: z.number().int().min(0).nullable(),
  amount: z.number().int().min(0).nullable(),
  debit: z.number().int().min(0).nullable(),
  credit: z.number().int().min(0).nullable(),
  type: z.number().int().min(0).nullable(),
  notes: z.number().int().min(0).nullable(),
});

export const importPreviewSchema = z.object({
  account_id: z.string().min(1, "Target account is required"),
  csv_text: z.string().min(1, "CSV content is required").max(2_000_000),
  mapping: importColumnMappingSchema.optional(),
});

export const importCommitRowSchema = z.object({
  occurred_at: z.string().regex(isoDateRegex),
  merchant: z.string().trim().min(1).max(140),
  type: z.enum(["income", "expense"]),
  amount: z.number().int().positive(),
  category_id: z.string().min(1).nullable().optional(),
  notes: z.string().trim().max(500).optional().default(""),
});

export const importCommitSchema = z.object({
  account_id: z.string().min(1, "Target account is required"),
  filename: z.string().trim().min(1).max(180),
  total_rows: z.number().int().min(0),
  rows: z.array(importCommitRowSchema).min(1, "At least one valid row is required").max(2000),
});

export const ruleCreateSchema = z
  .object({
    name: z.string().trim().min(1, "Rule name is required").max(80),
    priority: z.number().int().min(1).max(10_000).default(100),
    match_field: z.enum(["merchant", "notes", "any"]).default("merchant"),
    match_type: z.enum(["contains", "starts_with", "regex"]),
    pattern: z.string().trim().min(1, "Pattern is required").max(120),
    tx_type: z.enum(["income", "expense"]).nullable().optional().default(null),
    min_amount: z.number().int().positive().nullable().optional().default(null),
    max_amount: z.number().int().positive().nullable().optional().default(null),
    category_id: z.string().min(1, "Category is required"),
    is_active: z.boolean().optional().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.match_type === "regex" && !isSafeRegex(val.pattern)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pattern"],
        message: "Pattern must be a valid, safe regular expression under 120 characters",
      });
    }
  });

export const ruleUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    priority: z.number().int().min(1).max(10_000).optional(),
    match_field: z.enum(["merchant", "notes", "any"]).optional(),
    match_type: z.enum(["contains", "starts_with", "regex"]).optional(),
    pattern: z.string().trim().min(1).max(120).optional(),
    tx_type: z.enum(["income", "expense"]).nullable().optional(),
    min_amount: z.number().int().positive().nullable().optional(),
    max_amount: z.number().int().positive().nullable().optional(),
    category_id: z.string().min(1).optional(),
    is_active: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.match_type === "regex" && val.pattern && !isSafeRegex(val.pattern)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pattern"],
        message: "Pattern must be a valid, safe regular expression under 120 characters",
      });
    }
  });

export const ruleApplySchema = z.object({
  scope: z.enum(["uncategorized", "all"]).default("uncategorized"),
  dryRun: z.boolean().optional().default(false),
});

export const budgetUpsertSchema = z.object({
  category_id: z.string().min(1, "Category is required"),
  month: z.string().regex(monthRegex, "Month must be YYYY-MM"),
  limit_amount: z.number().int().positive("Budget limit must be positive"),
  rollover: z.boolean().optional().default(false),
});

export const recurringCreateSchema = z.object({
  account_id: z.string().min(1, "Account is required"),
  category_id: z.string().min(1).nullable().optional().default(null),
  merchant: z.string().trim().min(1, "Merchant is required").max(140),
  type: z.enum(["income", "expense"]),
  amount: z.number().int().positive("Amount must be greater than zero"),
  cadence: z.enum(["weekly", "biweekly", "monthly", "yearly"]),
  next_due_date: z.string().regex(isoDateRegex, "Next due date must be YYYY-MM-DD"),
  notes: z.string().trim().max(300).optional().default(""),
  is_active: z.boolean().optional().default(true),
});

export const recurringUpdateSchema = z.object({
  account_id: z.string().min(1).optional(),
  category_id: z.string().min(1).nullable().optional(),
  merchant: z.string().trim().min(1).max(140).optional(),
  type: z.enum(["income", "expense"]).optional(),
  amount: z.number().int().positive().optional(),
  cadence: z.enum(["weekly", "biweekly", "monthly", "yearly"]).optional(),
  next_due_date: z.string().regex(isoDateRegex).optional(),
  notes: z.string().trim().max(300).optional(),
  is_active: z.boolean().optional(),
});

export const forecastInputSchema = z.object({
  horizonMonths: z.union([z.literal(3), z.literal(6), z.literal(12)]).default(6),
  monthlyIncomeDelta: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).default(0),
  discretionaryCutPercent: z.number().min(0).max(100).default(0),
  oneTimeExpenses: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().trim().min(1).max(100),
        amount: z.number().int().positive(),
        monthOffset: z.number().int().min(1).max(12),
      })
    )
    .max(20)
    .default([]),
});
