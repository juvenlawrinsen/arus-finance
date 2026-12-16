import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { deleteRule, updateRule } from "@/lib/services/rules";
import { ruleUpdateSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { id } = await context.params;
    const body = await parseJsonBody(request, ruleUpdateSchema);
    const rule = updateRule(db, user.id, id, body);
    return NextResponse.json({ rule });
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
    deleteRule(db, user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
