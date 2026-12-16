import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/auth";
import { listImportBatches } from "@/lib/services/imports";
import { getShellData } from "@/lib/shell-data";
import { ImportWizard } from "@/components/import/ImportWizard";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const db = getDb();
  const user = await requirePageUser(db);

  const [shell, initialBatches] = await Promise.all([
    Promise.resolve(getShellData(user.id, db)),
    Promise.resolve(listImportBatches(db, user.id)),
  ]);

  return (
    <AppShell
      user={user}
      accounts={shell.accounts}
      categories={shell.categories}
      title="Import CSV"
      subtitle="Upload bank statements with column auto-mapping, rule matching, and SHA-256 deduplication."
    >
      <ImportWizard
        accounts={shell.accounts}
        initialBatches={initialBatches}
        currency={user.currency}
      />
    </AppShell>
  );
}
