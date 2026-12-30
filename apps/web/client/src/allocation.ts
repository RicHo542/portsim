export type AllocationInputMode = "weights" | "amounts";

/** Parses a user-entered money amount. Blank means zero; negative or non-numeric input is invalid (null). */
export function parseAmountInput(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (text === "") return 0;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

/** Formats a prefilled money amount without unnecessary trailing zeros. Zero becomes blank for a clean input. */
export function formatAmountInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return String(Number(value.toFixed(2)));
}

/** Derived percentages keep enough precision that amount totals reconstruct to cents after saving. */
export function formatDerivedWeightPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return String(Number(value.toFixed(6)));
}

/** Prefills money inputs from percentage weights and a reference portfolio value. */
export function amountsFromWeights(items: Array<{ id: string; weightPct: number }>, referenceValue: number): Record<string, string> {
  const out: Record<string, string> = {};
  const reference = Number.isFinite(referenceValue) && referenceValue > 0 ? referenceValue : 0;
  for (const item of items) {
    out[item.id] = formatAmountInput((reference * (Number.isFinite(item.weightPct) ? item.weightPct : 0)) / 100);
  }
  return out;
}

export interface DerivedAmounts {
  weights: Record<string, string>;
  total: number;
  invalid: boolean;
  totalIsZero: boolean;
}

/**
 * Derives percentage weights from absolute amounts, where each amount is the
 * invested value for that holding. Weights are shares of the total entered
 * amount; totals of zero produce zero weights so validation can explain why.
 */
export function deriveAmounts(items: Array<{ id: string }>, amounts: Record<string, string>): DerivedAmounts {
  let total = 0;
  let invalid = false;
  const parsed = new Map<string, number | null>();
  for (const item of items) {
    const value = parseAmountInput(amounts[item.id] ?? "");
    parsed.set(item.id, value);
    if (value === null) {
      invalid = true;
    } else {
      total += value;
    }
  }
  const weights: Record<string, string> = {};
  for (const item of items) {
    const value = parsed.get(item.id) ?? 0;
    weights[item.id] = total > 0 && value !== null ? formatDerivedWeightPercent((value / total) * 100) : "0";
  }
  return { weights, total, invalid, totalIsZero: total <= 0 };
}
