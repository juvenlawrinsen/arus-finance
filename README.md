# Arus (`arus-finance`)

**Personal Finance, Smart Ledger & Cashflow Forecasting Platform**

Arus is a full-stack TypeScript financial ledger built with **Next.js 15 App Router**, **Node's built-in `node:sqlite` (`DatabaseSync`)**, **Tailwind CSS**, and zero-dependency SVG visualizations. Designed around editorial accounting clarity and integer minor-unit arithmetic, it replaces spreadsheet guesswork with deterministic cashflow modeling.

---

## Key Capabilities

- **Multi-Account Integer Ledger:** Accounts (`checking`, `savings`, `ewallet`, `credit`, `investment`) with live SQL-computed balances and atomic paired transfers inside `BEGIN IMMEDIATE` transactions.
- **RFC-4180 CSV Statement Importer:** 3-step import wizard with UTF-8 BOM stripping, delimiter auto-detection (`,`, `;`, `\t`), flexible date parsing, column mapping, priority rule matching, and SHA-256 deduplication (`idx_tx_user_dedupe`).
- **Priority Auto-Categorization Engine:** Ordered `contains`, `starts_with`, and guarded `regex` rules with live match counts and dry-run bulk apply.
- **Monthly Budget Pacing Monitor:** Tracks category spending velocity (`On track`, `Spending fast`, `Exceeded`), daily burn pace, and projected end-of-month spend.
- **Recurring Pattern Detector:** Identifies unconfirmed weekly, biweekly, monthly, and yearly commitments using merchant normalization, median interval clustering, and coefficient-of-variation stability checks (`CV <= 0.20`).
- **What-If Cashflow Forecast Studio:** Interactive 3/6/12-month projections with baseline vs. scenario curves, uncertainty bands, safety-threshold breach detection, runway calculation, and safe-to-spend allowances — excluding confirmed recurring merchants from historical discretionary baselines to eliminate double-counting.
- **Financial Reports & Exports:** Period comparisons (`3M`, `6M`, `12M`), SVG category breakdown and cashflow charts, top merchants, print-friendly stylesheet, and CSV/JSON exports.

---

## Architecture

```mermaid
flowchart TD
  UI["App Router Pages and Client Components (Next.js 15 + Tailwind)"] -->|"Server Components"| Services["Server Services (src/lib/services/*)"]
  UI -->|"REST JSON / Cookies"| API["Route Handlers (src/app/api/*)"]
  API -->|"Zod Validation"| Schemas["Zod Schemas (src/lib/validation/schemas.ts)"]
  API --> Services
  Services --> Domain["Pure Domain Engines (money, csv, rules, recurring, budgets, forecast)"]
  Services --> Auth["Auth and Sessions (scryptSync + SHA-256 cookies)"]
  Services --> SQLite["node:sqlite DatabaseSync (WAL + Migrations)"]
```

### Key Engineering Decisions

1. **Zero Native Addons via `node:sqlite`:** Uses Node's built-in `DatabaseSync` with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and plain-object row normalization (`toPlainRow` / `toPlainRows`) for safe React Server Component serialization.
2. **Exact Integer Minor-Unit Arithmetic:** All monetary values are parsed and stored as integer minor units (`IDR` scale `0`; `USD`/`EUR` scale `2`) to prevent IEEE-754 floating-point drift.
3. **Zero-Dependency SVG Charts:** `CashflowForecastChart`, `MonthlyCashflowChart`, and `CategoryBreakdownChart` render deterministic SVG directly in React without external chart runtime overhead.
4. **Shared Service Layer:** Server Components and REST API handlers call the same tested service functions directly rather than making self-HTTP round trips.

---

## Quickstart (Local Development)

### Prerequisites

- **Node.js 24+** (tested on Node.js v26.13.0 with built-in `node:sqlite`)
- **npm 10+**

### Setup & Run

```bash
cp .env.example .env
npm install
npm run db:seed
npm run dev
```

Open `http://localhost:3000` and click **Continue with demo workspace** (or sign in with `demo@arus.app` / `DemoPass123!`).

To test CSV deduplication immediately, visit `/import` and click **Load sample bank CSV** (`examples/sample-bank-statement.csv` contains 5 overlapping rows and 13 new transactions).

---

## Docker Deployment

Build and run the multi-stage standalone image with persistent SQLite storage:

```bash
docker build -t arus-finance .
docker run -d -p 3000:3000 -v arus_data:/app/data --name arus arus-finance
```

The container exposes `/api/health` for health checks and persists the SQLite database at `/app/data/arus.sqlite`.

---

## REST API Surface

| Domain | Endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Auth & Settings | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/settings` |
| Accounts & Categories | `GET/POST /api/accounts`, `PATCH/DELETE /api/accounts/[id]`, `GET/POST /api/categories`, `PATCH/DELETE /api/categories/[id]` |
| Ledger Transactions | `GET/POST /api/transactions`, `PATCH/DELETE /api/transactions/[id]`, `POST /api/transactions/bulk` |
| CSV Import | `POST /api/import/preview`, `POST /api/import/commit`, `GET /api/import/sample` |
| Categorization Rules | `GET/POST /api/rules`, `PATCH/DELETE /api/rules/[id]`, `POST /api/rules/preview`, `POST /api/rules/apply` |
| Budgets | `GET/POST /api/budgets`, `DELETE /api/budgets/[id]` |
| Recurring & Forecast | `GET/POST /api/recurring`, `PATCH/DELETE /api/recurring/[id]`, `GET/POST /api/forecast` |
| Reports & Export | `GET /api/reports/summary`, `GET /api/reports/export?format=csv\|json` |

---

## Verification & Test Pyramid

All checks run offline against isolated in-memory or temporary SQLite databases:

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm run lint        # ESLint across src/, scripts/, and tests/
npm test            # 14 Vitest suites (29 tests: 6 unit, 5 integration, 3 component)
npm run build       # Next.js 15 standalone production build
npm run verify:e2e  # Live next start server E2E verification across APIs & all 9 pages
```
