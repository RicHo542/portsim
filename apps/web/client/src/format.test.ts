import { describe, expect, test } from "bun:test";
import { fmtMoney, fmtPct, fmtWeightPct, instrumentKindLabel, numOr, toPct } from "./format";

describe("format helpers", () => {
  test("percent helpers distinguish fractions from percentage points", () => {
    expect(fmtPct(0.0842, 2)).toBe("8.42%");
    expect(fmtPct(0.0842, 2, true)).toBe("+8.42%");
    expect(fmtPct(-0.05, 1)).toBe("-5.0%");
    expect(fmtWeightPct(0.64, 0)).toBe("64%");
    expect(toPct(0.07, 2)).toBe(7);
    expect(fmtPct(null)).toBe("—");
  });

  test("money formatting uses the requested currency", () => {
    expect(fmtMoney(1234.5, "EUR", 0)).toBe("€1,235");
    expect(fmtMoney(12000, "USD", 0)).toBe("$12,000");
    expect(fmtMoney(undefined, "EUR")).toBe("—");
  });

  test("misc helpers", () => {
    expect(instrumentKindLabel("etf")).toBe("ETF");
    expect(instrumentKindLabel("stock")).toBe("Stock");
    expect(instrumentKindLabel("other")).toBe("Other");
    expect(instrumentKindLabel("cash")).toBe("Cash");
    expect(numOr("not-a-number", 5)).toBe(5);
    expect(numOr("12.5", 0)).toBe(12.5);
  });
});
