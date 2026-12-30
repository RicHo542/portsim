import type { Instrument, Portfolio, PortfolioInput, ProjectionWindowMode } from "../../types";

export interface DraftHolding {
  key: string;
  instrument: Instrument;
  /** Weight in percentage points as typed by the user, e.g. "64". */
  weight: string;
}

export interface PortfolioDraft {
  name: string;
  baseCurrency: string;
  initialCapital: string;
  monthlyContribution: string;
  targetAmount: string;
  targetYears: string;
  projectionLookbackYears: number;
  projectionWindowMode: ProjectionWindowMode;
  growthOverrides: Record<string, number>;
  holdings: DraftHolding[];
}

export function formatWeightInput(weight: number): string {
  return String(Number((weight * 100).toFixed(4)));
}

export function draftFromPortfolio(p: Portfolio): PortfolioDraft {
  return {
    name: p.name,
    baseCurrency: p.baseCurrency,
    initialCapital: String(p.initialCapital),
    monthlyContribution: String(p.monthlyContribution),
    targetAmount: String(p.targetAmount),
    targetYears: String(p.targetYears),
    projectionLookbackYears: p.projectionLookbackYears,
    projectionWindowMode: p.projectionWindowMode ?? "per_holding",
    growthOverrides: { ...p.growthOverrides },
    holdings: [...p.holdings]
      .sort((a, b) => b.weight - a.weight)
      .map((h) => ({ key: h.instrument.id, instrument: h.instrument, weight: formatWeightInput(h.weight) })),
  };
}

export function draftWeightSum(d: PortfolioDraft): number {
  return d.holdings.reduce((sum, h) => sum + (Number(h.weight) || 0), 0);
}

export function draftToPayload(p: Portfolio, d: PortfolioDraft): PortfolioInput {
  return {
    name: d.name.trim(),
    baseCurrency: d.baseCurrency,
    initialCapital: Number(d.initialCapital) || 0,
    monthlyContribution: Number(d.monthlyContribution) || 0,
    targetAmount: Number(d.targetAmount) || 0,
    targetYears: Math.round(Number(d.targetYears)) || 0,
    projectionLookbackYears: d.projectionLookbackYears,
    projectionWindowMode: d.projectionWindowMode,
    growthOverrides: d.growthOverrides,
    revision: p.revision,
    favorite: p.favorite,
    tags: p.tags,
    holdings: d.holdings
      .map((h) => ({ instrumentId: h.instrument.id, weight: (Number(h.weight) || 0) / 100 }))
      .filter((h) => h.weight > 0),
  };
}

/** Validation for the savings-target settings shown on the Savings target tab. */
export function targetSettingsErrors(d: PortfolioDraft): string[] {
  const errors: string[] = [];
  const initial = Number(d.initialCapital);
  const monthly = Number(d.monthlyContribution);
  const target = Number(d.targetAmount);
  const years = Number(d.targetYears);
  if (!Number.isFinite(initial) || initial < 0) errors.push("Initial capital must be zero or positive.");
  if (!Number.isFinite(monthly) || monthly < 0) errors.push("Monthly contribution must be zero or positive.");
  if (!Number.isFinite(target) || target < 0) errors.push("Target amount must be zero or positive.");
  if (!Number.isInteger(years) || years < 1 || years > 80) errors.push("Target duration must be a whole number from 1 to 80 years.");
  return errors;
}

export function draftErrors(d: PortfolioDraft): string[] {
  const errors: string[] = [];
  if (!d.name.trim()) errors.push("A portfolio name is required.");
  if (d.name.trim().length > 120) errors.push("The portfolio name must be at most 120 characters.");
  errors.push(...targetSettingsErrors(d));
  const cashRows = d.holdings.filter((h) => h.instrument.kind === "cash");
  if (cashRows.length > 1) errors.push("Only one cash line is allowed.");
  if (d.holdings.some((h) => h.instrument.kind === "cash" && h.instrument.currency !== d.baseCurrency)) {
    errors.push("The cash line must match the portfolio base currency.");
  }
  const positive = d.holdings.filter((h) => (Number(h.weight) || 0) > 0);
  if (positive.length === 0) errors.push("Add at least one holding with a positive weight.");
  if (d.holdings.some((h) => !Number.isFinite(Number(h.weight)) || Number(h.weight) < 0)) {
    errors.push("Weights must be zero or positive.");
  }
  if (positive.length > 0) {
    const sum = draftWeightSum(d);
    if (Math.abs(sum - 100) > 0.02) {
      errors.push(`Weights currently total ${Number(sum.toFixed(2))}%. They must sum to 100% — use Normalize to fix rounding.`);
    }
  }
  return errors;
}

export function draftEqual(a: PortfolioDraft, b: PortfolioDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function normalizeDraft(d: PortfolioDraft): PortfolioDraft {
  const sum = draftWeightSum(d);
  if (sum <= 0) {
    const n = d.holdings.length;
    if (n === 0) return d;
    const even = Number((100 / n).toFixed(2));
    return {
      ...d,
      holdings: d.holdings.map((h, i) => ({
        ...h,
        weight: String(i === n - 1 ? Number((100 - even * (n - 1)).toFixed(2)) : even),
      })),
    };
  }
  const parsed = d.holdings.map((h) => Number(h.weight) || 0);
  const rounded = parsed.map((w) => Number(((w / sum) * 100).toFixed(2)));
  const diff = Number((100 - rounded.reduce((a, b) => a + b, 0)).toFixed(2));
  const targetIdx = parsed.reduce((best, w, i) => (w > parsed[best] ? i : best), 0);
  rounded[targetIdx] = Number((rounded[targetIdx] + diff).toFixed(2));
  return { ...d, holdings: d.holdings.map((h, i) => ({ ...h, weight: String(rounded[i]) })) };
}

export function makeInstrumentCash(currency: string, id: string): Instrument {
  return { id, kind: "cash", symbol: "CASH", name: `Cash (${currency})`, currency, exchange: "CASH" };
}
