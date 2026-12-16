import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { getShellData } from "@/lib/shell-data";
import { listEvaluatedBudgets } from "@/lib/services/budgets";
import { computeUserForecast } from "@/lib/services/forecast";
import { listRecurringItems } from "@/lib/services/recurring";
import { getReportsSummary } from "@/lib/services/reports";
import { listTransactions } from "@/lib/services/transactions";
import { AppShell } from "@/components/layout/AppShell";
import { OverviewView } from "@/components/overview/OverviewView";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const now = new Date();
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [shell, reports, budgetSummary, recurring, recent, forecast90] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(getReportsSummary(db, user.id, 6, now)),
    Promise.resolve(listEvaluatedBudgets(db, user.id, currentMonth, now)),
    Promise.resolve(listRecurringItems(db, user.id)),
    Promise.resolve(listTransactions(db, user.id, { page: 1, pageSize: 8 })),
    Promise.resolve(computeUserForecast(db, user.id, { horizonMonths: 3, referenceDate: now })),
  ]);

  const upcomingRecurring = recurring
    .filter((item) => item.is_active === 1 && item.next_due_date <= thirtyDaysLater)
    .slice(0, 6);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Overview"
      subtitle="Live balances, monthly cashflow pace, and 90-day liquidity outlook."
    >
      <OverviewView
        currency={user.currency}
        safetyThreshold={user.safety_threshold}
        accounts={shell.accounts}
        monthlySeries={reports.monthlySeries}
        budgets={budgetSummary.budgets}
        upcomingRecurring={upcomingRecurring}
        recentTransactions={recent.items}
        forecast90={forecast90}
      />
    </AppShell>
  );
}
