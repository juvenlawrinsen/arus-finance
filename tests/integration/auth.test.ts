import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/client";
import {
  createSession,
  ensureDefaultCategories,
  getUserBySessionToken,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";

describe("auth and session lifecycle integration", () => {
  it("hashes and verifies passwords using scrypt + timingSafeEqual", () => {
    const hash = hashPassword("StrongPass99!");
    expect(hash).toContain(":");
    expect(verifyPassword("StrongPass99!", hash)).toBe(true);
    expect(verifyPassword("WrongPass!", hash)).toBe(false);
    expect(verifyPassword("anything", "malformed")).toBe(false);
  });

  it("creates, resolves, and expires sessions cleanly", () => {
    const db = createTestDb();
    try {
      const userId = randomUUID();
      const now = new Date("2026-12-02T00:00:00Z");

      db.prepare(
        `INSERT INTO users (id, email, name, password_hash, currency, safety_threshold, created_at)
         VALUES (?, ?, ?, ?, 'IDR', 5000000, ?)`
      ).run(userId, "alex@arus.app", "Alex", hashPassword("Test1234!"), now.toISOString());

      ensureDefaultCategories(db, userId);
      const cats = db
        .prepare("SELECT COUNT(*) AS cnt FROM categories WHERE user_id = ?")
        .get(userId) as { cnt: number };
      expect(Number(cats.cnt)).toBe(12);

      const session = createSession(db, userId, now);
      const resolved = getUserBySessionToken(db, session.token, now);
      expect(resolved?.email).toBe("alex@arus.app");
      expect(Object.getPrototypeOf(resolved)).toBe(Object.prototype);

      const future = new Date("2026-12-20T00:00:00Z");
      expect(getUserBySessionToken(db, session.token, future)).toBeNull();
    } finally {
      db.close();
    }
  });
});
