import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { listAccounts } from "@/lib/services/accounts";
import { getShellData } from "@/lib/shell-data";
import { AccountsClient } from "@/components/accounts/AccountsClient";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const [shell, allAccounts] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(listAccounts(db, user.id, { includeArchived: true })),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Accounts & settings"
      subtitle="Manage bank, e-wallet, savings, and credit accounts alongside workspace preferences."
    >
      <AccountsClient initialAccounts={allAccounts} user={user} />
    </AppShell>
  );
}
