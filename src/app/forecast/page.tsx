import { getDb, toPlainRows } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import type { ForecastHistoricalTransaction } from "@/lib/domain/forecast";
import { getLiquidBalance } from "@/lib/services/accounts";
import { listRecurringAndSuggestions } from "@/lib/services/recurring";
import { getShellData } from "@/lib/shell-data";
import { ForecastStudio } from "@/components/forecast/ForecastStudio";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function ForecastPage() {
  const db = getDb();
  const user = await requirePageUser(db);
  const now = new Date();

  const lookbackDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 7, 1)
  )
    .toISOString()
    .slice(0, 10);

  const [shell, liquidBalance, recurringData, historyRows] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(getLiquidBalance(db, user.id)),
    Promise.resolve(listRecurringAndSuggestions(db, user.id, now)),
    Promise.resolve(
      toPlainRows<ForecastHistoricalTransaction>(
        db
          .prepare(
            `SELECT type, amount, occurred_at, merchant
             FROM transactions
             WHERE user_id = ? AND type != 'transfer' AND occurred_at >= ?
             ORDER BY occurred_at ASC`
          )
          .all(user.id, lookbackDate)
      ).map((row) => ({ ...row, amount: Number(row.amount) }))
    ),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="What-if forecast studio"
      subtitle="Model income adjustments, discretionary savings cuts, and planned expenses against your liquidity floor."
    >
      <ForecastStudio
        currency={user.currency}
        currentLiquidBalance={liquidBalance}
        safetyThreshold={user.safety_threshold}
        historicalTransactions={historyRows}
        initialRecurring={recurringData.items}
        initialSuggestions={recurringData.suggestions}
        accounts={shell.accounts}
        categories={shell.categories}
      />
    </AppShell>
  );
}
