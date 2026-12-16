import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { bulkTransactions } from "@/lib/services/transactions";
import { transactionBulkSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, transactionBulkSchema);
    const result = bulkTransactions(db, user.id, body);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
