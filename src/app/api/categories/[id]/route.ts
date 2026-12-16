import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { deleteCategory, updateCategory } from "@/lib/services/categories";
import { categoryUpdateSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { id } = await context.params;
    const body = await parseJsonBody(request, categoryUpdateSchema);
    const category = updateCategory(db, user.id, id, body);
    return NextResponse.json({ category });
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
    deleteCategory(db, user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
