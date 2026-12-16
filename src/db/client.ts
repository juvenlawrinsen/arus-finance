import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "@/db/migrate";

let cachedDb: DatabaseSync | null = null;
let cachedDbPath: string | null = null;

/**
 * Converts a node:sqlite null-prototype row into a plain JS object safe for RSC serialization.
 */
export function toPlainRow<T extends object>(row: unknown): T {
  if (!row || typeof row !== "object") {
    return row as T;
  }
  return Object.assign({}, row) as T;
}

/**
 * Converts an array of node:sqlite rows into plain JS objects safe for RSC serialization.
 */
export function toPlainRows<T extends object>(rows: unknown[]): T[] {
  return rows.map((row) => toPlainRow<T>(row));
}

/**
 * Executes a synchronous callback inside an immediate SQLite transaction.
 */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection is already closing.
    }
    throw err;
  }
}

export function resolveDbPath(): string {
  const configured = process.env.ARUS_DB_PATH?.trim() || "./data/arus.sqlite";
  if (configured === ":memory:") {
    return configured;
  }
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

/**
 * Returns the singleton SQLite database handle with WAL and migrations initialized.
 */
export function getDb(): DatabaseSync {
  const targetPath = resolveDbPath();
  if (cachedDb && cachedDbPath === targetPath) {
    return cachedDb;
  }

  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
    cachedDbPath = null;
  }

  if (targetPath !== ":memory:") {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  if (targetPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(db);

  cachedDb = db;
  cachedDbPath = targetPath;
  return db;
}

/**
 * Creates a fresh isolated in-memory database with migrations applied for testing.
 */
export function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  runMigrations(db);
  return db;
}

export function closeDb(): void {
  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
    cachedDbPath = null;
  }
}
