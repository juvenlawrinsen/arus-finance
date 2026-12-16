import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 3199;
const HOST = "127.0.0.1";
const BASE_URL = `http://${HOST}:${PORT}`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) {
        const json = (await res.json()) as { status?: string };
        if (json.status === "ok") {
          return;
        }
      }
    } catch {
      // Server still booting
    }
    await sleep(300);
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms`);
}

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, "Expected Set-Cookie header from auth endpoint");
  const match = /arus_session=([^;]+)/.exec(setCookieHeader);
  assert.ok(match && match[1], "Expected arus_session cookie token");
  return `arus_session=${match[1]}`;
}

async function main() {
  const tempDbPath = path.join(os.tmpdir(), `arus-e2e-${Date.now()}.sqlite`);
  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

  let serverLogs = "";
  const child: ChildProcess = spawn(
    process.execPath,
    [nextBin, "start", "-p", String(PORT), "-H", HOST],
    {
      cwd: process.cwd(),
      shell: false,
      env: {
        ...process.env,
        ARUS_DB_PATH: tempDbPath,
        ARUS_COOKIE_SECURE: "false",
        NODE_ENV: "production",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  child.stdout?.on("data", (chunk) => {
    serverLogs += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    serverLogs += String(chunk);
  });

  try {
    await waitForHealth();
    console.log("✓ Health endpoint verified");

    // 1. Unauthenticated / should redirect to /login
    const unauthOverview = await fetch(`${BASE_URL}/`, { redirect: "manual" });
    assert.equal(unauthOverview.status, 307);
    assert.ok(unauthOverview.headers.get("location")?.includes("/login"));

    // 2. Direct login with demo credentials on fresh unseeded DB (auto-seeds) + wrong password check
    const badLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "demo@arus.app", password: "WrongPassword123!" }),
    });
    assert.equal(badLoginRes.status, 401);

    const directLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "demo@arus.app", password: "DemoPass123!" }),
    });
    assert.equal(directLoginRes.status, 200);
    extractSessionCookie(directLoginRes.headers.get("set-cookie"));

    // 3. Demo sign-in button endpoint
    const demoRes = await fetch(`${BASE_URL}/api/auth/demo`, { method: "POST" });
    assert.equal(demoRes.status, 200);
    const cookie = extractSessionCookie(demoRes.headers.get("set-cookie"));

    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { user: { email: string } };
    assert.equal(meJson.user.email, "demo@arus.app");
    console.log("✓ Demo authentication & session verified");

    // 3. SSR page checks across all 9 routes
    const authedPages = [
      "/",
      "/transactions",
      "/import",
      "/rules",
      "/budgets",
      "/forecast",
      "/reports",
      "/accounts",
    ];
    for (const route of authedPages) {
      const pageRes = await fetch(`${BASE_URL}${route}`, {
        headers: { Cookie: cookie },
        redirect: "manual",
      });
      assert.equal(pageRes.status, 200, `Expected 200 OK on ${route}`);
      const html = await pageRes.text();
      assert.ok(!html.includes("Application error"), `SSR error on ${route}`);
    }
    const loginPageRes = await fetch(`${BASE_URL}/login`);
    assert.equal(loginPageRes.status, 200);
    console.log("✓ All 9 SSR pages returned 200 OK");

    // 4. Accounts + Paired Transfer atomicity
    const accountsRes = await fetch(`${BASE_URL}/api/accounts`, {
      headers: { Cookie: cookie },
    });
    const { accounts } = (await accountsRes.json()) as {
      accounts: Array<{ id: string; name: string; current_balance: number }>;
    };
    assert.equal(accounts.length, 4);
    const bca = accounts.find((a) => a.name === "BCA Checking")!;
    const bibit = accounts.find((a) => a.name === "Bibit Savings")!;
    const bcaBefore = bca.current_balance;
    const bibitBefore = bibit.current_balance;

    const transferRes = await fetch(`${BASE_URL}/api/transactions`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: bca.id,
        to_account_id: bibit.id,
        type: "transfer",
        amount: 250_000,
        occurred_at: "2026-12-01",
        merchant: "E2E Paired Transfer",
      }),
    });
    assert.equal(transferRes.status, 201);
    const { transaction: createdTransfer } = (await transferRes.json()) as {
      transaction: { id: string };
    };

    const accountsAfterTransfer = (await (
      await fetch(`${BASE_URL}/api/accounts`, { headers: { Cookie: cookie } })
    ).json()) as { accounts: Array<{ id: string; current_balance: number }> };
    assert.equal(
      accountsAfterTransfer.accounts.find((a) => a.id === bca.id)!.current_balance,
      bcaBefore - 250_000
    );
    assert.equal(
      accountsAfterTransfer.accounts.find((a) => a.id === bibit.id)!.current_balance,
      bibitBefore + 250_000
    );

    const delTransferRes = await fetch(`${BASE_URL}/api/transactions/${createdTransfer.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(delTransferRes.status, 200);
    console.log("✓ Paired transfer create & atomic delete verified");

    // 5. CSV preview, commit, and idempotent deduplication
    const sampleCsv = fs.readFileSync(
      path.join(process.cwd(), "examples", "sample-bank-statement.csv"),
      "utf8"
    );
    const previewRes = await fetch(`${BASE_URL}/api/import/preview`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: bca.id, csv_text: sampleCsv }),
    });
    assert.equal(previewRes.status, 200);
    const preview = (await previewRes.json()) as {
      totalRows: number;
      duplicateRows: number;
      validRows: number;
      rows: Array<{
        occurred_at: string;
        merchant: string;
        type: "income" | "expense";
        amount: number;
        category_id: string | null;
        notes: string;
        isDuplicate: boolean;
        error: string | null;
      }>;
    };
    assert.equal(preview.totalRows, 18);
    assert.equal(preview.duplicateRows, 5);
    assert.equal(preview.validRows, 13);

    const commitRes = await fetch(`${BASE_URL}/api/import/commit`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: bca.id,
        filename: "sample-bank-statement.csv",
        total_rows: preview.totalRows,
        rows: preview.rows
          .filter((r) => !r.error && !r.isDuplicate)
          .map((r) => ({
            occurred_at: r.occurred_at,
            merchant: r.merchant,
            type: r.type,
            amount: r.amount,
            category_id: r.category_id,
            notes: r.notes,
          })),
      }),
    });
    assert.equal(commitRes.status, 201);
    const commitJson = (await commitRes.json()) as { importedCount: number };
    assert.equal(commitJson.importedCount, 13);

    const secondPreviewRes = await fetch(`${BASE_URL}/api/import/preview`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: bca.id, csv_text: sampleCsv }),
    });
    const secondPreview = (await secondPreviewRes.json()) as {
      duplicateRows: number;
      validRows: number;
    };
    assert.equal(secondPreview.duplicateRows, 18);
    assert.equal(secondPreview.validRows, 0);
    console.log("✓ CSV import & SHA-256 deduplication verified");

    // 6. Rules, Budgets, Recurring, Forecast, Reports, Settings, Logout
    const rulesApplyRes = await fetch(`${BASE_URL}/api/rules/apply`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "uncategorized", dryRun: true }),
    });
    assert.equal(rulesApplyRes.status, 200);

    const budgetsRes = await fetch(`${BASE_URL}/api/budgets`, {
      headers: { Cookie: cookie },
    });
    assert.equal(budgetsRes.status, 200);

    const recurringRes = await fetch(`${BASE_URL}/api/recurring`, {
      headers: { Cookie: cookie },
    });
    assert.equal(recurringRes.status, 200);
    const recurringJson = (await recurringRes.json()) as {
      items: unknown[];
      suggestions: unknown[];
    };
    assert.ok(recurringJson.items.length >= 6);
    assert.ok(recurringJson.suggestions.length >= 1);

    const forecastRes = await fetch(`${BASE_URL}/api/forecast`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        horizonMonths: 6,
        monthlyIncomeDelta: 2_000_000,
        discretionaryCutPercent: 15,
        oneTimeExpenses: [{ label: "E2E Laptop", amount: 5_000_000, monthOffset: 2 }],
      }),
    });
    assert.equal(forecastRes.status, 200);

    const reportsRes = await fetch(`${BASE_URL}/api/reports/summary?months=6`, {
      headers: { Cookie: cookie },
    });
    assert.equal(reportsRes.status, 200);

    const exportRes = await fetch(`${BASE_URL}/api/reports/export?format=csv`, {
      headers: { Cookie: cookie },
    });
    assert.equal(exportRes.status, 200);
    assert.ok(exportRes.headers.get("content-type")?.includes("text/csv"));

    const settingsRes = await fetch(`${BASE_URL}/api/auth/settings`, {
      method: "PATCH",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ safety_threshold: 6_000_000 }),
    });
    assert.equal(settingsRes.status, 200);

    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meAfterLogout.status, 401);
    console.log("✓ Rules, budgets, recurring, forecast, reports, settings, and logout verified");
  } catch (err) {
    console.error("E2E verification failed. Server logs:\n", serverLogs);
    throw err;
  } finally {
    child.kill();
    await sleep(300);
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tempDbPath}${suffix}`;
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // Ignore file lock cleanup edge case
        }
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
