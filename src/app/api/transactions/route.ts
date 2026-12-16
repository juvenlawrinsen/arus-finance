import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import {
  createTransaction,
  listTransactions,
  type TransactionFilters,
} from "@/lib/services/transactions";
import { transactionCreateSchema } from "@/lib/validation/schemas";
import type { TransactionType } from "@/types/models";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { searchParams } = new URL(request.url);

    const typeParam = searchParams.get("type");
    const validType: TransactionType | undefined =
      typeParam === "income" || typeParam === "expense" || typeParam === "transfer"
        ? typeParam
        : undefined;

    const minRaw = searchParams.get("minAmount");
    const maxRaw = searchParams.get("maxAmount");
    const pageRaw = searchParams.get("page");
    const pageSizeRaw = searchParams.get("pageSize");

    const filters: TransactionFilters = {
      search: searchParams.get("search") ?? undefined,
      accountId: searchParams.get("accountId") ?? undefined,
      categoryId: searchParams.get("categoryId") ?? undefined,
      type: validType,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      minAmount: minRaw ? Number(minRaw) : undefined,
      maxAmount: maxRaw ? Number(maxRaw) : undefined,
      page: pageRaw ? Number(pageRaw) : 1,
      pageSize: pageSizeRaw ? Number(pageSizeRaw) : 25,
    };

    const result = listTransactions(db, user.id, filters);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, transactionCreateSchema);
    const created = createTransaction(db, user.id, body);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
