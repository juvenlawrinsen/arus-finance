import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { listEvaluatedBudgets } from "@/lib/services/budgets";
import { getShellData } from "@/lib/shell-data";
import { BudgetsClient } from "@/components/budgets/BudgetsClient";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function BudgetsPage() {
  const db = getDb();
  const user = await requirePageUser(db);
  const now = new Date();
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  const [shell, initialSummary] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(listEvaluatedBudgets(db, user.id, currentMonth, now)),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Budgets"
      subtitle="Monitor monthly category limits, daily spending pace, and end-of-month projections."
    >
      <BudgetsClient
        initialSummary={initialSummary}
        categories={shell.categories}
        currency={user.currency}
      />
    </AppShell>
  );
}
