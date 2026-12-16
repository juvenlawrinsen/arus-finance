import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { exportTransactionsReport } from "@/lib/services/reports";
import type { TransactionType } from "@/types/models";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { searchParams } = new URL(request.url);
    const formatParam = searchParams.get("format") === "json" ? "json" : "csv";
    const typeParam = searchParams.get("type");
    const validType: TransactionType | undefined =
      typeParam === "income" || typeParam === "expense" || typeParam === "transfer"
        ? typeParam
        : undefined;

    const exported = exportTransactionsReport(db, user.id, formatParam, user.currency, {
      search: searchParams.get("search") ?? undefined,
      accountId: searchParams.get("accountId") ?? undefined,
      categoryId: searchParams.get("categoryId") ?? undefined,
      type: validType,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
    });

    return new NextResponse(exported.content, {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
