import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { listEvaluatedBudgets, upsertBudget } from "@/lib/services/budgets";
import { budgetUpsertSchema, monthRegex } from "@/lib/validation/schemas";

function currentMonthIso(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { searchParams } = new URL(request.url);
    const rawMonth = searchParams.get("month") ?? currentMonthIso();
    const month = monthRegex.test(rawMonth) ? rawMonth : currentMonthIso();

    const summary = listEvaluatedBudgets(db, user.id, month);
    return NextResponse.json(summary);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, budgetUpsertSchema);
    const budget = upsertBudget(db, user.id, body);
    return NextResponse.json({ budget }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
