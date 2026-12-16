import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { toPlainRow, toPlainRows } from "@/db/client";
import { ConflictError, NotFoundError } from "@/lib/api-errors";
import type { Category, CategoryKind } from "@/types/models";

export function listCategories(db: DatabaseSync, userId: string): Category[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, name, kind, color, icon
       FROM categories
       WHERE user_id = ?
       ORDER BY kind ASC, name ASC`
    )
    .all(userId);
  return toPlainRows<Category>(rows);
}

export function getCategoryById(
  db: DatabaseSync,
  userId: string,
  categoryId: string
): Category {
  const row = db
    .prepare(
      `SELECT id, user_id, name, kind, color, icon
       FROM categories
       WHERE user_id = ? AND id = ?`
    )
    .get(userId, categoryId);
  if (!row) {
    throw new NotFoundError("Category not found");
  }
  return toPlainRow<Category>(row);
}

export function createCategory(
  db: DatabaseSync,
  userId: string,
  input: { name: string; kind: CategoryKind; color: string; icon: string }
): Category {
  const existing = db
    .prepare("SELECT id FROM categories WHERE user_id = ? AND name = ? AND kind = ?")
    .get(userId, input.name, input.kind);

  if (existing) {
    throw new ConflictError(`Category "${input.name}" already exists for ${input.kind}`);
  }

  const id = randomUUID();
  db.prepare(
    `INSERT INTO categories (id, user_id, name, kind, color, icon)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, userId, input.name, input.kind, input.color, input.icon);

  return getCategoryById(db, userId, id);
}

export function updateCategory(
  db: DatabaseSync,
  userId: string,
  categoryId: string,
  input: { name?: string; color?: string; icon?: string }
): Category {
  const existing = getCategoryById(db, userId, categoryId);
  const nextName = input.name ?? existing.name;
  const nextColor = input.color ?? existing.color;
  const nextIcon = input.icon ?? existing.icon;

  db.prepare(
    `UPDATE categories SET name = ?, color = ?, icon = ? WHERE id = ? AND user_id = ?`
  ).run(nextName, nextColor, nextIcon, categoryId, userId);

  return getCategoryById(db, userId, categoryId);
}

export function deleteCategory(db: DatabaseSync, userId: string, categoryId: string): void {
  const result = db
    .prepare("DELETE FROM categories WHERE id = ? AND user_id = ?")
    .run(categoryId, userId);

  if (result.changes === 0) {
    throw new NotFoundError("Category not found");
  }
}
