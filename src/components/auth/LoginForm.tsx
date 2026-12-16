"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { CurrencyCode } from "@/types/models";

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("IDR");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "signin"
          ? { email, password }
          : { name, email, password, currency };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Authentication failed");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Unable to reach authentication server");
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to initialize demo workspace");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while starting demo workspace");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-between bg-pine p-8 text-white sm:p-12">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-jade text-white">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-base font-semibold">Arus</p>
            <p className="text-xs text-white/70">Personal finance & cashflow ledger</p>
          </div>
        </div>

        <div className="my-12 max-w-md space-y-6">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Clear personal cashflow, built like a real ledger.
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            Track multi-account transfers with integer precision, import bank statements with
            automatic deduplication, pace monthly budgets, and stress-test your runway in the
            What-If Forecast Studio.
          </p>

          <dl className="grid grid-cols-2 gap-4 border-t border-white/15 pt-6 text-xs">
            <div>
              <dt className="text-white/65">Arithmetic model</dt>
              <dd className="mt-1 font-medium text-white">Integer minor-unit ledger</dd>
            </div>
            <div>
              <dt className="text-white/65">Bank statement import</dt>
              <dd className="mt-1 font-medium text-white">RFC-4180 CSV + SHA-256 dedupe</dd>
            </div>
            <div>
              <dt className="text-white/65">Forecast engine</dt>
              <dd className="mt-1 font-medium text-white">3, 6, and 12-month scenarios</dd>
            </div>
            <div>
              <dt className="text-white/65">Supported currencies</dt>
              <dd className="mt-1 font-medium text-white">IDR, USD, and EUR</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-white/60">
          Demo workspace includes 6 months of realistic transactions, budgets, rules, and
          recurring bills.
        </p>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-lg border border-ledger-border bg-surface p-6 sm:p-8">
          <div className="grid grid-cols-2 gap-1 rounded-md border border-ledger-border bg-ledger-row p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`rounded py-2 text-xs font-medium transition-colors ${
                mode === "signin"
                  ? "bg-surface text-ink border border-ledger-border"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded py-2 text-xs font-medium transition-colors ${
                mode === "register"
                  ? "bg-surface text-ink border border-ledger-border"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Create account
            </button>
          </div>

          <div className="mt-6">
            <h2 className="text-lg font-semibold text-ink">
              {mode === "signin" ? "Sign in to your workspace" : "Create your ledger workspace"}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              {mode === "signin"
                ? "Enter your credentials or launch the pre-seeded demo workspace below."
                : "Set up a private SQLite-backed ledger in seconds."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "register" ? (
              <Input
                label="Workspace or full name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Mercer"
                required
              />
            ) : null}

            <Input
              label="Email address"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="demo@arus.app"
              required
            />

            <Input
              label="Password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              required
            />

            {mode === "register" ? (
              <Select
                label="Primary currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              >
                <option value="IDR">Indonesian Rupiah (IDR)</option>
                <option value="USD">US Dollar (USD)</option>
                <option value="EUR">Euro (EUR)</option>
              </Select>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="rounded-md border border-crimson/25 bg-crimson-soft px-3 py-2 text-xs text-crimson"
              >
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={loading} className="w-full">
              {loading
                ? "Please wait..."
                : mode === "signin"
                  ? "Sign in"
                  : "Create workspace"}
            </Button>
          </form>

          <div className="mt-5 border-t border-ledger-border pt-5">
            <Button
              variant="secondary"
              onClick={handleDemoLogin}
              disabled={loading}
              className="w-full"
            >
              Continue with demo workspace
            </Button>
            <p className="mt-2 text-center text-xs text-ink-muted tabular-nums">
              Demo credentials: demo@arus.app / DemoPass123!
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
