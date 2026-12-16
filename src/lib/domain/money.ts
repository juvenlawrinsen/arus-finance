import type { CurrencyCode } from "@/types/models";

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  scale: number;
  locale: string;
  label: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  IDR: {
    code: "IDR",
    symbol: "Rp",
    scale: 0,
    locale: "id-ID",
    label: "Indonesian Rupiah (IDR)",
  },
  USD: {
    code: "USD",
    symbol: "$",
    scale: 2,
    locale: "en-US",
    label: "US Dollar (USD)",
  },
  EUR: {
    code: "EUR",
    symbol: "€",
    scale: 2,
    locale: "en-IE",
    label: "Euro (EUR)",
  },
};

/**
 * Parses a user-entered or CSV money string/number into integer minor units.
 * Returns null if the input cannot be parsed as a finite monetary figure.
 */
export function parseMoneyInput(raw: string | number, currency: CurrencyCode): number | null {
  const { scale } = CURRENCIES[currency];

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return null;
    }
    if (scale === 0) {
      return Math.round(raw);
    }
    return Math.round(raw * 100);
  }

  let text = raw.trim();
  if (!text) {
    return null;
  }

  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) {
    negative = true;
    text = text.slice(1, -1).trim();
  }

  // Strip currency codes/symbols and spaces
  text = text.replace(/^(rp|idr|usd|eur|\$|€)\s*/i, "").replace(/\s*(rp|idr|usd|eur|\$|€)$/i, "");
  text = text.replace(/\s+/g, "");

  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith("+")) {
    text = text.slice(1);
  }

  // Handle trailing minus like "250.00-"
  if (text.endsWith("-")) {
    negative = !negative;
    text = text.slice(0, -1);
  }

  if (!text || !/^[0-9.,]+$/.test(text)) {
    return null;
  }

  const dotCount = (text.match(/\./g) ?? []).length;
  const commaCount = (text.match(/,/g) ?? []).length;

  let normalized = text;

  if (dotCount > 0 && commaCount > 0) {
    const lastDot = text.lastIndexOf(".");
    const lastComma = text.lastIndexOf(",");
    if (lastComma > lastDot) {
      // European / Indonesian format: 1.250.000,50
      normalized = text.replace(/\./g, "").replace(",", ".");
    } else {
      // US format: 1,250,000.50
      normalized = text.replace(/,/g, "");
    }
  } else if (dotCount > 0) {
    if (dotCount > 1) {
      normalized = text.replace(/\./g, "");
    } else {
      const parts = text.split(".");
      const frac = parts[1] ?? "";
      if (frac.length === 3 && parts[0].length >= 1) {
        // Thousands separator such as 1.250 or 500.000
        normalized = text.replace(".", "");
      } else {
        normalized = text;
      }
    }
  } else if (commaCount > 0) {
    if (commaCount > 1) {
      normalized = text.replace(/,/g, "");
    } else {
      const parts = text.split(",");
      const frac = parts[1] ?? "";
      if (frac.length === 3 && parts[0].length >= 1) {
        normalized = text.replace(",", "");
      } else {
        normalized = text.replace(",", ".");
      }
    }
  }

  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) {
    return null;
  }

  const wholePart = match[1];
  const fracPart = match[2] ?? "";

  if (scale === 0) {
    let whole = Number.parseInt(wholePart, 10);
    if (fracPart.length > 0 && Number.parseInt(fracPart.slice(0, 1), 10) >= 5) {
      whole += 1;
    }
    if (!Number.isSafeInteger(whole)) {
      return null;
    }
    const result = negative ? -whole : whole;
    return result === 0 ? 0 : result;
  }

  const paddedFrac = (fracPart + "000").slice(0, 3);
  let cents = Number.parseInt(paddedFrac.slice(0, 2), 10);
  if (Number.parseInt(paddedFrac.slice(2, 3), 10) >= 5) {
    cents += 1;
  }

  let major = Number.parseInt(wholePart, 10);
  if (cents >= 100) {
    major += 1;
    cents -= 100;
  }

  const minorUnits = major * 100 + cents;
  if (!Number.isSafeInteger(minorUnits)) {
    return null;
  }
  const result = negative ? -minorUnits : minorUnits;
  return result === 0 ? 0 : result;
}

/**
 * Formats integer minor units into a display currency string.
 */
export function formatMoney(
  minorUnits: number,
  currency: CurrencyCode,
  options?: { signed?: boolean; showSymbol?: boolean }
): string {
  const cfg = CURRENCIES[currency];
  const signed = options?.signed ?? false;
  const showSymbol = options?.showSymbol ?? true;

  const isNegative = minorUnits < 0;
  const absMinor = Math.abs(Math.round(minorUnits));
  const majorValue = cfg.scale === 0 ? absMinor : absMinor / 10 ** cfg.scale;

  const formattedNumber = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: cfg.scale,
    maximumFractionDigits: cfg.scale,
  }).format(majorValue);

  const signPrefix = isNegative ? "-" : signed && absMinor > 0 ? "+" : "";
  if (!showSymbol) {
    return `${signPrefix}${formattedNumber}`;
  }
  const space = currency === "IDR" ? " " : "";
  return `${signPrefix}${cfg.symbol}${space}${formattedNumber}`;
}

/**
 * Formats large minor-unit amounts compactly for KPI headers and chart axes.
 */
export function formatCompactMoney(minorUnits: number, currency: CurrencyCode): string {
  const cfg = CURRENCIES[currency];
  const isNegative = minorUnits < 0;
  const absMajor =
    cfg.scale === 0 ? Math.abs(minorUnits) : Math.abs(minorUnits) / 10 ** cfg.scale;

  const sign = isNegative ? "-" : "";
  const space = currency === "IDR" ? " " : "";

  if (absMajor >= 1_000_000_000) {
    return `${sign}${cfg.symbol}${space}${(absMajor / 1_000_000_000).toFixed(1)}B`;
  }
  if (absMajor >= 1_000_000) {
    return `${sign}${cfg.symbol}${space}${(absMajor / 1_000_000).toFixed(1)}M`;
  }
  if (absMajor >= 1_000) {
    return `${sign}${cfg.symbol}${space}${(absMajor / 1_000).toFixed(1)}K`;
  }

  return formatMoney(minorUnits, currency);
}

/**
 * Converts integer minor units to major numeric value (for form prefill).
 */
export function minorToMajorString(minorUnits: number, currency: CurrencyCode): string {
  const { scale } = CURRENCIES[currency];
  if (scale === 0) {
    return String(Math.round(minorUnits));
  }
  return (minorUnits / 10 ** scale).toFixed(scale);
}
