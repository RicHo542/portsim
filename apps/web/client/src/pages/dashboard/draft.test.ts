import { describe, expect, test } from "bun:test";
import type { Portfolio } from "../../types";
import {
  draftEqual,
  draftErrors,
  draftFromPortfolio,
  draftToPayload,
  draftWeightSum,
  normalizeDraft,
  type PortfolioDraft,
} from "./draft";

function samplePortfolio(): Portfolio {
  return {
    id: "portfolio-1",
    name: "Sample",
    baseCurrency: "EUR",
    initialCapital: 10000,
    monthlyContribution: 300,
    targetAmount: 500000,
    targetYears: 25,
    projectionLookbackYears: 5,
    projectionWindowMode: "per_holding",
    growthOverrides: { eunl: 0.06 },
    revision: 3,
    favorite: false,
    tags: [],
    holdings: [
      {
        instrument: { id: "eunl", kind: "etf", symbol: "EUNL.DE", name: "iShares Core MSCI World", currency: "EUR" },
        weight: 0.7,
      },
      {
        instrument: { id: "cash", kind: "cash", symbol: "CASH", name: "Cash (EUR)", currency: "EUR" },
        weight: 0.3,
      },
    ],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

function draftWith(weights: string[]): PortfolioDraft {
  const base = draftFromPortfolio(samplePortfolio());
  return {
    ...base,
    holdings: weights.map((weight, i) => ({
      key: `h${i}`,
      instrument: {
        id: `h${i}`,
        kind: i === 0 ? "etf" : "stock",
        symbol: `H${i}`,
        name: `Holding ${i}`,
        currency: "EUR",
      },
      weight,
    })),
  };
}

describe("portfolio draft", () => {
  test("round-trips a saved portfolio to percentage-point inputs", () => {
    const draft = draftFromPortfolio(samplePortfolio());
    expect(draft.holdings.map((h) => h.weight)).toEqual(["70", "30"]);
    expect(draft.initialCapital).toBe("10000");
    expect(draftEqual(draft, draftFromPortfolio(samplePortfolio()))).toBe(true);

    const payload = draftToPayload(samplePortfolio(), draft);
    expect(payload.revision).toBe(3);
    expect(payload.holdings).toEqual([
      { instrumentId: "eunl", weight: 0.7 },
      { instrumentId: "cash", weight: 0.3 },
    ]);
    expect(payload.growthOverrides).toEqual({ eunl: 0.06 });
    expect(payload.projectionLookbackYears).toBe(5);
    expect(payload.projectionWindowMode).toBe("per_holding");
    expect(draftErrors(draft)).toEqual([]);
  });

  test("normalize distributes rounding residual and leaves zero weights at zero", () => {
    const normalized = normalizeDraft(draftWith(["10", "20", "0"]));
    expect(draftWeightSum(normalized)).toBeCloseTo(100, 6);
    expect(Number(normalized.holdings[2].weight)).toBe(0);
    expect(normalized.holdings[0].weight).toBe("33.33");
    expect(normalized.holdings[1].weight).toBe("66.67");

    const equal = normalizeDraft(draftWith(["0", "0", "0"]));
    expect(equal.holdings.map((h) => h.weight)).toEqual(["33.33", "33.33", "33.34"]);
    expect(draftWeightSum(equal)).toBe(100);
  });

  test("validation catches weight sums, duplicates of cash, and mismatched cash currency", () => {
    const bad = draftWith(["50", "30"]);
    expect(draftErrors(bad).some((e) => e.includes("must sum to 100%"))).toBe(true);

    const fixed = normalizeDraft(bad);
    expect(draftErrors(fixed)).toEqual([]);

    const missingName = { ...fixed, name: "   " };
    expect(draftErrors(missingName).some((e) => e.includes("name is required"))).toBe(true);

    const cashA = { id: "cash-a", kind: "cash" as const, symbol: "CASH", name: "Cash", currency: "EUR" };
    const cashB = { id: "cash-b", kind: "cash" as const, symbol: "CASH", name: "Cash", currency: "EUR" };
    const twoCash: PortfolioDraft = {
      ...fixed,
      holdings: [
        { key: "a", instrument: cashA, weight: "50" },
        { key: "b", instrument: cashB, weight: "50" },
      ],
    };
    expect(draftErrors(twoCash).some((e) => e.includes("Only one cash line"))).toBe(true);

    const wrongCash: PortfolioDraft = {
      ...fixed,
      holdings: [{ key: "a", instrument: { ...cashA, currency: "USD" }, weight: "100" }],
    };
    expect(draftErrors(wrongCash).some((e) => e.includes("must match the portfolio base currency"))).toBe(true);
  });

  test("payload drops zero-weight rows and keeps positive weights", () => {
    const draft = normalizeDraft(draftWith(["100", "0"]));
    const payload = draftToPayload(samplePortfolio(), draft);
    expect(payload.holdings).toHaveLength(1);
    expect(payload.holdings[0].weight).toBeCloseTo(1, 8);
  });
});
