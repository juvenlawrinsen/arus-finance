import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { deleteBudget } from "@/lib/services/budgets";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { id } = await context.params;
    deleteBudget(db, user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
