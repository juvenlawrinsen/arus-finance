import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { listRules } from "@/lib/services/rules";
import { getShellData } from "@/lib/shell-data";
import { AppShell } from "@/components/layout/AppShell";
import { RulesClient } from "@/components/rules/RulesClient";

export const dynamic = "force-dynamic";

export default async function RulesPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const [shell, initialRules] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(listRules(db, user.id)),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Categorization rules"
      subtitle="Priority-ordered pattern matching with live preview and dry-run bulk apply."
    >
      <RulesClient initialRules={initialRules} categories={shell.categories} />
    </AppShell>
  );
}
