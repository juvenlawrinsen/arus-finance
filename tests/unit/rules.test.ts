import { describe, expect, it } from "vitest";
import { evaluateRules, isSafeRegex, previewRuleMatches } from "@/lib/domain/rules";
import type { CategorizationRule } from "@/types/models";

function makeRule(overrides: Partial<CategorizationRule>): CategorizationRule {
  return {
    id: "r1",
    user_id: "u1",
    name: "Test rule",
    priority: 100,
    match_field: "merchant",
    match_type: "contains",
    pattern: "kopi",
    tx_type: "expense",
    min_amount: null,
    max_amount: null,
    category_id: "cat-1",
    is_active: 1,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("rules domain engine", () => {
  it("evaluates active rules in ascending priority order and ignores paused rules", () => {
    const rules: CategorizationRule[] = [
      makeRule({ id: "low", name: "General coffee", priority: 50, pattern: "kopi", category_id: "cat-dining" }),
      makeRule({ id: "high", name: "Work coffee override", priority: 10, pattern: "office", match_field: "notes", category_id: "cat-work" }),
      makeRule({ id: "paused", priority: 1, pattern: "kopi", category_id: "cat-paused", is_active: 0 }),
    ];

    const match = evaluateRules(
      { merchant: "Kopi Kenangan", notes: "Office meeting", type: "expense", amount: 45_000 },
      rules
    );
    expect(match).toEqual({
      ruleId: "high",
      ruleName: "Work coffee override",
      categoryId: "cat-work",
    });
  });

  it("supports starts_with, regex, type constraints, and amount ranges", () => {
    const rules: CategorizationRule[] = [
      makeRule({
        id: "r-big",
        priority: 10,
        match_type: "starts_with",
        pattern: "Gojek",
        min_amount: 100_000,
        category_id: "cat-airport",
      }),
      makeRule({
        id: "r-small",
        priority: 20,
        match_type: "regex",
        pattern: "^(Gojek|Grab)",
        max_amount: 99_999,
        category_id: "cat-commute",
      }),
    ];

    expect(
      evaluateRules({ merchant: "Gojek Ride", type: "expense", amount: 35_000 }, rules)?.categoryId
    ).toBe("cat-commute");
    expect(
      evaluateRules({ merchant: "Gojek Car", type: "expense", amount: 150_000 }, rules)?.categoryId
    ).toBe("cat-airport");
    expect(
      evaluateRules({ merchant: "Gojek Refund", type: "income", amount: 35_000 }, rules)
    ).toBeNull();
  });

  it("safely rejects invalid, overlong, or nested-quantifier regex patterns without throwing", () => {
    expect(isSafeRegex("[invalid(")).toBe(false);
    expect(isSafeRegex("(a+)+$")).toBe(false);
    expect(isSafeRegex("a".repeat(121))).toBe(false);
    expect(isSafeRegex("^(Spotify|Netflix)$")).toBe(true);

    const preview = previewRuleMatches(
      [
        { id: "t1", merchant: "Spotify Premium", type: "expense", amount: 54990 },
        { id: "t2", merchant: "Indomaret", type: "expense", amount: 50000 },
      ],
      {
        match_field: "merchant",
        match_type: "regex",
        pattern: "[broken(",
        tx_type: "expense",
        min_amount: null,
        max_amount: null,
      }
    );
    expect(preview.matchCount).toBe(0);
  });
});
