import { NextResponse } from "next/server";
import { getDb, toPlainRow } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { settingsSchema } from "@/lib/validation/schemas";
import type { User } from "@/types/models";

export async function PATCH(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, settingsSchema);

    const nextName = body.name ?? user.name;
    const nextCurrency = body.currency ?? user.currency;
    const nextThreshold = body.safety_threshold ?? user.safety_threshold;

    db.prepare(
      `UPDATE users SET name = ?, currency = ?, safety_threshold = ? WHERE id = ?`
    ).run(nextName, nextCurrency, nextThreshold, user.id);

    const row = db
      .prepare("SELECT id, email, name, currency, safety_threshold, created_at FROM users WHERE id = ?")
      .get(user.id);
    const updated = toPlainRow<User>(row);

    return NextResponse.json({
      user: { ...updated, safety_threshold: Number(updated.safety_threshold) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
