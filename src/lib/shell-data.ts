import type { DatabaseSync } from "node:sqlite";
import { getDb } from "@/db/client";
import { listAccounts } from "@/lib/services/accounts";
import { listCategories } from "@/lib/services/categories";
import type { AccountWithBalance, Category } from "@/types/models";

export interface ShellData {
  accounts: AccountWithBalance[];
  categories: Category[];
}

export function getShellData(userId: string, db: DatabaseSync = getDb()): ShellData {
  const accounts = listAccounts(db, userId, { includeArchived: false });
  const categories = listCategories(db, userId);
  return { accounts, categories };
}
