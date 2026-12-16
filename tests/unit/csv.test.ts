import { describe, expect, it } from "vitest";
import {
  computeDedupeHash,
  detectColumnMapping,
  formatCsv,
  parseCsv,
  parseFlexibleDate,
} from "@/lib/domain/csv";

describe("csv domain engine", () => {
  it("strips UTF-8 BOM, detects semicolon delimiter, and parses escaped quotes & embedded newlines", () => {
    const raw =
      '\uFEFFDate;Description;Amount;Notes\r\n' +
      '2026-11-05;"Superindo ""Kemang""";-485000;"Line 1\nLine 2"\r\n' +
      '2026-11-06;Kopi Kenangan;-42000;Morning coffee\r\n';

    const parsed = parseCsv(raw);
    expect(parsed.delimiter).toBe(";");
    expect(parsed.headers).toEqual(["Date", "Description", "Amount", "Notes"]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0][1]).toBe('Superindo "Kemang"');
    expect(parsed.rows[0][3]).toBe("Line 1\nLine 2");
  });

  it("detects tab-delimited files and infers column mappings", () => {
    const raw = "Tanggal\tKeterangan\tDebit\tCredit\tMemo\n05/11/2026\tIndomaret\t75000\t0\tSnacks";
    const parsed = parseCsv(raw);
    expect(parsed.delimiter).toBe("\t");
    const mapping = detectColumnMapping(parsed.headers);
    expect(mapping.date).toBe(0);
    expect(mapping.merchant).toBe(1);
    expect(mapping.debit).toBe(2);
    expect(mapping.credit).toBe(3);
    expect(mapping.notes).toBe(4);
  });

  it("parses multiple date formats into YYYY-MM-DD and rejects invalid calendar dates", () => {
    expect(parseFlexibleDate("2026-11-05")).toBe("2026-11-05");
    expect(parseFlexibleDate("05/11/2026")).toBe("2026-11-05");
    expect(parseFlexibleDate("11/25/2026")).toBe("2026-11-25");
    expect(parseFlexibleDate("05-11-2026")).toBe("2026-11-05");
    expect(parseFlexibleDate("05 Nov 2026")).toBe("2026-11-05");
    expect(parseFlexibleDate("2026-02-30")).toBeNull();
    expect(parseFlexibleDate("not-a-date")).toBeNull();
  });

  it("computes deterministic normalized SHA-256 dedupe hashes and formats RFC-4180 CSV", () => {
    const h1 = computeDedupeHash({
      accountId: "acc-1",
      occurredAt: "2026-11-05",
      signedAmount: -485000,
      merchant: "  Superindo   Supermarket ",
    });
    const h2 = computeDedupeHash({
      accountId: "acc-1",
      occurredAt: "2026-11-05",
      signedAmount: -485000,
      merchant: "superindo supermarket",
    });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);

    const exported = formatCsv(["Date", "Merchant"], [["2026-11-05", 'Cafe "A, B"']]);
    expect(exported).toBe('Date,Merchant\r\n2026-11-05,"Cafe ""A, B"""');
  });
});
