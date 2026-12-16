import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import {
  createRecurringItem,
  listRecurringAndSuggestions,
} from "@/lib/services/recurring";
import { recurringCreateSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const result = listRecurringAndSuggestions(db, user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, recurringCreateSchema);
    const item = createRecurringItem(db, user.id, body);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
