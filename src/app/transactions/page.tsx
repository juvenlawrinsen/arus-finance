import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { listTransactions } from "@/lib/services/transactions";
import { getShellData } from "@/lib/shell-data";
import { AppShell } from "@/components/layout/AppShell";
import { TransactionsClient } from "@/components/transactions/TransactionsClient";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const [shell, initialData] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(listTransactions(db, user.id, { page: 1, pageSize: 25 })),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Transactions"
      subtitle="Filterable multi-account ledger with paired transfers and bulk operations."
    >
      <TransactionsClient
        initialData={initialData}
        accounts={shell.accounts}
        categories={shell.categories}
        currency={user.currency}
      />
    </AppShell>
  );
}
