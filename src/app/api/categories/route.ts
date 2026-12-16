import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { createCategory, listCategories } from "@/lib/services/categories";
import { categoryCreateSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const categories = listCategories(db, user.id);
    return NextResponse.json({ categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, categoryCreateSchema);
    const category = createCategory(db, user.id, body);
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
