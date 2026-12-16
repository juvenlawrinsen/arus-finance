import { createHash } from "node:crypto";

export interface ParsedCsv {
  delimiter: "," | ";" | "\t";
  headers: string[];
  rows: string[][];
}

export interface ColumnMapping {
  date: number | null;
  merchant: number | null;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  type: number | null;
  notes: number | null;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Computes a deterministic SHA-256 deduplication key for a transaction row.
 */
export function computeDedupeHash(input: {
  accountId: string;
  occurredAt: string;
  signedAmount: number;
  merchant: string;
}): string {
  const normalizedMerchant = input.merchant.trim().toLowerCase().replace(/\s+/g, " ");
  const payload = `${input.accountId}|${input.occurredAt}|${input.signedAmount}|${normalizedMerchant}`;
  return createHash("sha256").update(payload).digest("hex");
}

function splitLogicalLines(sample: string, maxLines: number): string[] {
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < sample.length && lines.length < maxLines; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
      continue;
    }
    if ((ch === "\r" || ch === "\n") && !inQuotes) {
      if (ch === "\r" && sample[i + 1] === "\n") {
        i++;
      }
      if (current.trim().length > 0) {
        lines.push(current);
      }
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0 && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function detectDelimiter(sample: string): "," | ";" | "\t" {
  const candidates: Array<"," | ";" | "\t"> = [",", ";", "\t"];
  const lines = splitLogicalLines(sample, 5);
  if (lines.length === 0) {
    return ",";
  }

  let bestDelimiter: "," | ";" | "\t" = ",";
  let bestScore = -1;

  for (const delimiter of candidates) {
    const counts = lines.map((line) => countUnquotedDelimiters(line, delimiter));
    const minCount = Math.min(...counts);
    const totalCount = counts.reduce((acc, c) => acc + c, 0);
    if (minCount > 0 && totalCount > bestScore) {
      bestScore = totalCount;
      bestDelimiter = delimiter;
    }
  }

  return bestDelimiter;
}

function countUnquotedDelimiters(line: string, delimiter: string): number {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      count++;
    }
  }
  return count;
}

/**
 * Parses an RFC-4180 CSV string with BOM removal, delimiter auto-detection,
 * escaped quotes (""), and embedded newlines inside quoted cells.
 */
export function parseCsv(rawInput: string): ParsedCsv {
  const text = rawInput.replace(/^\uFEFF/, "");
  if (!text.trim()) {
    return { delimiter: ",", headers: [], rows: [] };
  }

  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    records.push(currentRow);
  }

  if (records.length === 0) {
    return { delimiter, headers: [], rows: [] };
  }

  const [headers, ...rows] = records;
  return {
    delimiter,
    headers: headers.map((h) => h.trim()),
    rows,
  };
}

/**
 * Infers transaction column indices from CSV headers.
 */
export function detectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    date: null,
    merchant: null,
    amount: null,
    debit: null,
    credit: null,
    type: null,
    notes: null,
  };

  headers.forEach((header, idx) => {
    const h = header.toLowerCase().trim();
    if (mapping.date === null && /\b(date|tanggal|tgl|posted|occurred)\b/.test(h)) {
      mapping.date = idx;
      return;
    }
    if (
      mapping.merchant === null &&
      /\b(merchant|description|desc|payee|narrative|keterangan|uraian|name)\b/.test(h)
    ) {
      mapping.merchant = idx;
      return;
    }
    if (mapping.debit === null && /\b(debit|withdrawal|outflow|expense|keluar)\b/.test(h)) {
      mapping.debit = idx;
      return;
    }
    if (mapping.credit === null && /\b(credit|deposit|inflow|income|masuk)\b/.test(h)) {
      mapping.credit = idx;
      return;
    }
    if (mapping.amount === null && /\b(amount|nominal|jumlah|value|total)\b/.test(h)) {
      mapping.amount = idx;
      return;
    }
    if (mapping.type === null && /\b(type|kind|dk|d\/c|direction)\b/.test(h)) {
      mapping.type = idx;
      return;
    }
    if (mapping.notes === null && /\b(notes|note|memo|catatan|reference|ref)\b/.test(h)) {
      mapping.notes = idx;
    }
  });

  return mapping;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function formatIsoDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Parses ISO, European, US, and named-month date strings into canonical YYYY-MM-DD.
 */
export function parseFlexibleDate(raw: string): string | null {
  const input = raw.trim();
  if (!input) {
    return null;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(input);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? formatIsoDateParts(year, month, day) : null;
  }

  // DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY
  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(input);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    const isSlash = input.includes("/");

    // Disambiguate DD/MM vs MM/DD: if second > 12, must be MM/DD; if first > 12, must be DD/MM.
    if (second > 12 && isValidCalendarDate(year, first, second)) {
      return formatIsoDateParts(year, first, second);
    }
    if (first > 12 && isValidCalendarDate(year, second, first)) {
      return formatIsoDateParts(year, second, first);
    }
    // For dashes (DD-MM-YYYY) or ambiguous slash dates, default to DD/MM/YYYY (standard bank format)
    if (!isSlash && isValidCalendarDate(year, second, first)) {
      return formatIsoDateParts(year, second, first);
    }
    if (isValidCalendarDate(year, second, first)) {
      return formatIsoDateParts(year, second, first);
    }
    if (isValidCalendarDate(year, first, second)) {
      return formatIsoDateParts(year, first, second);
    }
    return null;
  }

  // DD MMM YYYY (e.g. "05 Nov 2026")
  const namedMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(input);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = MONTH_NAMES[namedMatch[2].toLowerCase()];
    const year = Number(namedMatch[3]);
    if (month && isValidCalendarDate(year, month, day)) {
      return formatIsoDateParts(year, month, day);
    }
  }

  return null;
}

/**
 * Formats rows as an RFC-4180 CSV string with proper escaping.
 */
export function formatCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escapeCell = (value: string | number | null | undefined): string => {
    const str = value === null || value === undefined ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ];
  return lines.join("\r\n");
}
