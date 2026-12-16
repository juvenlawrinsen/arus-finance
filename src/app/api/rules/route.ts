import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { createRule, listRules } from "@/lib/services/rules";
import { ruleCreateSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const rules = listRules(db, user.id);
    return NextResponse.json({ rules });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, ruleCreateSchema);
    const rule = createRule(db, user.id, body);
    return NextResponse.json({ rule }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
