import { NextResponse } from "next/server";
import { getDb, toPlainRow } from "@/db/client";
import { seedDemoUser } from "@/db/seed";
import { handleApiError } from "@/lib/api-errors";
import { createSession, setSessionCookie } from "@/lib/auth";
import type { User } from "@/types/models";

export async function POST() {
  try {
    const db = getDb();
    const { userId } = seedDemoUser(db);

    const session = createSession(db, userId);
    await setSessionCookie(session.token, session.expiresAt);

    const row = db
      .prepare("SELECT id, email, name, currency, safety_threshold, created_at FROM users WHERE id = ?")
      .get(userId);
    const user = toPlainRow<User>(row);

    return NextResponse.json({
      user: { ...user, safety_threshold: Number(user.safety_threshold) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
