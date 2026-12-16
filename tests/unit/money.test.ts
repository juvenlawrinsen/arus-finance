import { describe, expect, it } from "vitest";
import {
  formatCompactMoney,
  formatMoney,
  minorToMajorString,
  parseMoneyInput,
} from "@/lib/domain/money";

describe("money domain engine", () => {
  it("parses IDR formatted strings with dots, prefixes, and negative parentheses", () => {
    expect(parseMoneyInput("Rp 1.250.000", "IDR")).toBe(1_250_000);
    expect(parseMoneyInput("150000", "IDR")).toBe(150_000);
    expect(parseMoneyInput("(250.000)", "IDR")).toBe(-250_000);
    expect(parseMoneyInput("-485.000", "IDR")).toBe(-485_000);
    expect(parseMoneyInput("Rp 1.250.000,00", "IDR")).toBe(1_250_000);
  });

  it("parses USD and EUR inputs into integer minor units without floating-point drift", () => {
    expect(parseMoneyInput("$1,250.55", "USD")).toBe(125_055);
    expect(parseMoneyInput("(250.00)", "USD")).toBe(-25_000);
    expect(parseMoneyInput("-45,500.00", "USD")).toBe(-4_550_000);
    expect(parseMoneyInput("€1.250,75", "EUR")).toBe(125_075);
    expect(parseMoneyInput("19.99", "USD")).toBe(1_999);
    expect(parseMoneyInput(19.99, "USD")).toBe(1_999);
  });

  it("returns null for invalid or non-numeric money strings", () => {
    expect(parseMoneyInput("", "IDR")).toBeNull();
    expect(parseMoneyInput("abc", "USD")).toBeNull();
    expect(parseMoneyInput(Number.NaN, "USD")).toBeNull();
  });

  it("handles trailing minus, explicit plus, rounding, and signed zero", () => {
    expect(parseMoneyInput("250.00-", "USD")).toBe(-25_000);
    expect(parseMoneyInput("+150.000", "IDR")).toBe(150_000);
    expect(parseMoneyInput("1,250.995", "USD")).toBe(125_100);
    expect(parseMoneyInput("-0", "IDR")).toBe(0);
  });

  it("formats minor units cleanly for IDR, USD, and EUR", () => {
    expect(formatMoney(1_250_000, "IDR")).toContain("Rp");
    expect(formatMoney(1_250_000, "IDR", { signed: true })).toMatch(/^\+Rp/);
    expect(formatMoney(-450_000, "IDR")).toMatch(/^-Rp/);
    expect(formatMoney(125_050, "USD")).toBe("$1,250.50");
    expect(formatMoney(-25_000, "USD")).toBe("-$250.00");
    expect(formatMoney(50_025, "EUR")).toContain("€");
    expect(minorToMajorString(12_550, "USD")).toBe("125.50");
    expect(minorToMajorString(500_000, "IDR")).toBe("500000");
  });

  it("formats compact amounts for chart axes and KPI tiles", () => {
    expect(formatCompactMoney(18_500_000, "IDR")).toBe("Rp 18.5M");
    expect(formatCompactMoney(450_000, "IDR")).toBe("Rp 450.0K");
    expect(formatCompactMoney(125_000, "USD")).toBe("$1.3K");
  });
});
