import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, toPlainRow, withTransaction } from "@/db/client";
import type { CategoryKind, User } from "@/types/models";

export const SESSION_COOKIE_NAME = "arus_session";
const SESSION_TTL_DAYS = 14;

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) {
    return false;
  }
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(
  db: DatabaseSync,
  userId: string,
  now: Date = new Date()
): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(randomUUID(), userId, tokenHash, expiresAt, createdAt);

  return { token, expiresAt };
}

export function getUserBySessionToken(
  db: DatabaseSync,
  token: string,
  now: Date = new Date()
): User | null {
  if (!token) {
    return null;
  }
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.currency, u.safety_threshold, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (User & { expires_at: string }) | undefined;

  if (!row) {
    return null;
  }

  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  return toPlainRow<User>({
    id: row.id,
    email: row.email,
    name: row.name,
    currency: row.currency,
    safety_threshold: Number(row.safety_threshold),
    created_at: row.created_at,
  });
}

export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  const cookieStore = await cookies();
  const secure = process.env.ARUS_COOKIE_SECURE === "true";
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    expires: new Date(expiresAt),
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(token));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser(db: DatabaseSync = getDb()): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return getUserBySessionToken(db, token);
}

export async function requireUser(db: DatabaseSync = getDb()): Promise<User> {
  const user = await getSessionUser(db);
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requirePageUser(db: DatabaseSync = getDb()): Promise<User> {
  const user = await getSessionUser(db);
  if (!user) {
    redirect("/login");
  }
  return user;
}

interface DefaultCategorySeed {
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  { name: "Salary", kind: "income", color: "#0E7C66", icon: "briefcase" },
  { name: "Freelance", kind: "income", color: "#15997E", icon: "laptop" },
  { name: "Investment Return", kind: "income", color: "#2D6A4F", icon: "trending-up" },
  { name: "Housing & Rent", kind: "expense", color: "#1F4E5F", icon: "home" },
  { name: "Utilities & Internet", kind: "expense", color: "#3B7A8C", icon: "zap" },
  { name: "Groceries", kind: "expense", color: "#4D8B55", icon: "shopping-basket" },
  { name: "Dining & Coffee", kind: "expense", color: "#C97A16", icon: "coffee" },
  { name: "Transport", kind: "expense", color: "#5C6B73", icon: "car" },
  { name: "Subscriptions", kind: "expense", color: "#6B5B95", icon: "repeat" },
  { name: "Health & Personal", kind: "expense", color: "#C43E3E", icon: "heart" },
  { name: "Shopping", kind: "expense", color: "#9E5A63", icon: "shopping-bag" },
  { name: "Account Transfer", kind: "transfer", color: "#556861", icon: "arrow-left-right" },
];

/**
 * Ensures the standard starter categories exist for a user without overwriting custom edits.
 */
export function ensureDefaultCategories(db: DatabaseSync, userId: string): void {
  withTransaction(db, () => {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO categories (id, user_id, name, kind, color, icon)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const cat of DEFAULT_CATEGORIES) {
      stmt.run(randomUUID(), userId, cat.name, cat.kind, cat.color, cat.icon);
    }
  });
}
