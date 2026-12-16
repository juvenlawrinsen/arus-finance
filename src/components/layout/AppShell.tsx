"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Plus,
  SlidersHorizontal,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { TransactionModal } from "@/components/transactions/TransactionModal";
import { Button } from "@/components/ui/Button";
import type { AccountWithBalance, Category, User } from "@/types/models";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { href: "/transactions", label: "Transactions", icon: <ArrowLeftRight className="h-4 w-4" /> },
  { href: "/forecast", label: "Forecast", icon: <TrendingUp className="h-4 w-4" /> },
  { href: "/budgets", label: "Budgets", icon: <PieChart className="h-4 w-4" /> },
  { href: "/import", label: "Import CSV", icon: <Upload className="h-4 w-4" /> },
  { href: "/rules", label: "Rules", icon: <SlidersHorizontal className="h-4 w-4" /> },
  { href: "/reports", label: "Reports", icon: <BarChart3 className="h-4 w-4" /> },
  { href: "/accounts", label: "Accounts", icon: <CreditCard className="h-4 w-4" /> },
];

export interface AppShellProps {
  user: User;
  accounts: AccountWithBalance[];
  categories: Category[];
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  user,
  accounts,
  categories,
  title,
  subtitle,
  actions,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState(false);

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-pine text-white">
      <div>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-jade text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight text-white">Arus</p>
              <p className="text-xs text-white/65">Financial ledger</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded p-1 text-white/75 hover:bg-white/10 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3 pt-4">
          <Button
            onClick={() => {
              setMobileOpen(false);
              setTxModalOpen(true);
            }}
            className="w-full justify-center"
          >
            <Plus className="h-4 w-4" />
            Add transaction
          </Button>
        </div>

        <nav aria-label="Primary navigation" className="mt-4 space-y-1 px-3">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-pine-muted text-white"
                    : "text-white/75 hover:bg-pine-hover hover:text-white"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-white/65">{user.email}</p>
          </div>
          <span className="rounded border border-white/20 px-1.5 py-0.5 font-mono text-xs text-white/85">
            {user.currency}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-3 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      <aside className="no-print hidden w-64 shrink-0 border-r border-pine lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen ? (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-ink/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-ledger-border bg-pine px-4 py-3 text-white lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-md p-1.5 text-white/85 hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">Arus</span>
          <button
            type="button"
            onClick={() => setTxModalOpen(true)}
            aria-label="Add transaction"
            className="rounded-md bg-jade px-2.5 py-1 text-xs font-medium text-white"
          >
            Add
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-3 border-b border-ledger-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                {title}
              </h1>
              {subtitle ? <p className="mt-1 text-sm text-ink-muted">{subtitle}</p> : null}
            </div>
            {actions ? <div className="no-print flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
          {children}
        </main>
      </div>

      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        accounts={accounts}
        categories={categories}
        currency={user.currency}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}
