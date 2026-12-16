import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { previewCsvImport } from "@/lib/services/imports";
import { importPreviewSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, importPreviewSchema);
    const preview = previewCsvImport(db, user.id, body);
    return NextResponse.json(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
