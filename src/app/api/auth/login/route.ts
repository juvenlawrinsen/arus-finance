import { NextResponse } from "next/server";
import { getDb, toPlainRow } from "@/db/client";
import { DEMO_USER_EMAIL, seedDemoUser } from "@/db/seed";
import { AppError, handleApiError, parseJsonBody } from "@/lib/api-errors";
import { createSession, setSessionCookie, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/lib/validation/schemas";
import type { User } from "@/types/models";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, loginSchema);
    const db = getDb();
    const email = body.email.toLowerCase();

    const findUserByEmail = () =>
      db
        .prepare(
          `SELECT id, email, name, password_hash, currency, safety_threshold, created_at
           FROM users WHERE email = ?`
        )
        .get(email) as (User & { password_hash: string }) | undefined;

    let row = findUserByEmail();
    if (!row && email === DEMO_USER_EMAIL) {
      seedDemoUser(db);
      row = findUserByEmail();
    }

    if (!row || !verifyPassword(body.password, String(row.password_hash))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }

    const session = createSession(db, String(row.id));
    await setSessionCookie(session.token, session.expiresAt);

    const user = toPlainRow<User>({
      id: row.id,
      email: row.email,
      name: row.name,
      currency: row.currency,
      safety_threshold: Number(row.safety_threshold),
      created_at: row.created_at,
    });

    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}
