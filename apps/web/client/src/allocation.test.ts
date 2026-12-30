import { describe, expect, test } from "bun:test";
import {
  amountsFromWeights,
  deriveAmounts,
  formatAmountInput,
  formatDerivedWeightPercent,
  parseAmountInput,
} from "./allocation";

describe("amount allocation helpers", () => {
  test("parses money input with commas, blanks and negatives", () => {
    expect(parseAmountInput("")).toBe(0);
    expect(parseAmountInput("   ")).toBe(0);
    expect(parseAmountInput("1,5")).toBe(1.5);
    expect(parseAmountInput(" 2 000 ")).toBe(2000);
    expect(parseAmountInput("-1")).toBeNull();
    expect(parseAmountInput("abc")).toBeNull();
  });

  test("formats prefilled amounts and derived weights", () => {
    expect(formatAmountInput(6000)).toBe("6000");
    expect(formatAmountInput(3333.333)).toBe("3333.33");
    expect(formatAmountInput(0)).toBe("");
    expect(formatDerivedWeightPercent(50)).toBe("50");
    expect(formatDerivedWeightPercent(100 / 3)).toBe("33.333333");
    expect(formatDerivedWeightPercent(0)).toBe("0");
  });

  test("prefills amounts from weights and a reference value", () => {
    const amounts = amountsFromWeights(
      [
        { id: "a", weightPct: 60 },
        { id: "b", weightPct: 30 },
        { id: "c", weightPct: 10 },
      ],
      10000,
    );
    expect(amounts).toEqual({ a: "6000", b: "3000", c: "1000" });
    expect(amountsFromWeights([{ id: "x", weightPct: 100 }], 0)).toEqual({ x: "" });
  });

  test("derives shares from entered amounts", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const derived = deriveAmounts(rows, { a: "5000", b: "3000", c: "2000" });
    expect(derived.total).toBe(10000);
    expect(derived.invalid).toBe(false);
    expect(derived.totalIsZero).toBe(false);
    expect(derived.weights).toEqual({ a: "50", b: "30", c: "20" });

    const equal = deriveAmounts(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      { a: "1000", b: "1000", c: "1000" },
    );
    expect(equal.weights.a).toBe("33.333333");
    const weightSum = Object.values(equal.weights).reduce((sum, w) => sum + Number(w), 0);
    expect(weightSum).toBeCloseTo(100, 5);
  });

  test("flags invalid and zero totals without inventing weights", () => {
    const invalid = deriveAmounts([{ id: "a" }, { id: "b" }], { a: "-5", b: "100" });
    expect(invalid.invalid).toBe(true);
    expect(invalid.weights.a).toBe("0");
    expect(invalid.weights.b).toBe("100");

    const zero = deriveAmounts([{ id: "a" }, { id: "b" }], { a: "", b: "0" });
    expect(zero.total).toBe(0);
    expect(zero.totalIsZero).toBe(true);
    expect(zero.weights).toEqual({ a: "0", b: "0" });
  });
});
