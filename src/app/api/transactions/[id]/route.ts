import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { deleteTransaction, updateTransaction } from "@/lib/services/transactions";
import { transactionUpdateSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { id } = await context.params;
    const body = await parseJsonBody(request, transactionUpdateSchema);
    const transaction = updateTransaction(db, user.id, id, body);
    return NextResponse.json({ transaction });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { id } = await context.params;
    const result = deleteTransaction(db, user.id, id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
