import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, toPlainRow, withTransaction } from "@/db/client";
import { ConflictError, handleApiError, parseJsonBody } from "@/lib/api-errors";
import {
  createSession,
  ensureDefaultCategories,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";
import { registerSchema } from "@/lib/validation/schemas";
import type { User } from "@/types/models";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, registerSchema);
    const db = getDb();
    const email = body.email.toLowerCase();

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      throw new ConflictError("An account with this email already exists");
    }

    const userId = randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(body.password);
    const defaultThreshold = body.currency === "IDR" ? 5_000_000 : 100_000;

    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO users (id, email, name, password_hash, currency, safety_threshold, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, email, body.name, passwordHash, body.currency, defaultThreshold, now);

      db.prepare(
        `INSERT INTO accounts (id, user_id, name, type, opening_balance, is_liquid, is_archived, created_at)
         VALUES (?, ?, 'Primary Checking', 'checking', 0, 1, 0, ?)`
      ).run(randomUUID(), userId, now);
    });

    ensureDefaultCategories(db, userId);

    const session = createSession(db, userId);
    await setSessionCookie(session.token, session.expiresAt);

    const userRow = db
      .prepare("SELECT id, email, name, currency, safety_threshold, created_at FROM users WHERE id = ?")
      .get(userId);
    const user = toPlainRow<User>(userRow);

    return NextResponse.json(
      { user: { ...user, safety_threshold: Number(user.safety_threshold) } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
