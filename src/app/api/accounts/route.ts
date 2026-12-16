import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { createAccount, listAccounts } from "@/lib/services/accounts";
import { accountCreateSchema } from "@/lib/validation/schemas";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") !== "false";
    const accounts = listAccounts(db, user.id, { includeArchived });
    return NextResponse.json({ accounts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, accountCreateSchema);
    const account = createAccount(db, user.id, body);
    return NextResponse.json({ account }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
