import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { getReportsSummary } from "@/lib/services/reports";
import { getShellData } from "@/lib/shell-data";
import { AppShell } from "@/components/layout/AppShell";
import { ReportsClient } from "@/components/reports/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const [shell, initialSummary] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(getReportsSummary(db, user.id, 6)),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Reports"
      subtitle="Category breakdown, cashflow velocity, top merchants, and exportable statements."
    >
      <ReportsClient initialSummary={initialSummary} currency={user.currency} />
    </AppShell>
  );
}
