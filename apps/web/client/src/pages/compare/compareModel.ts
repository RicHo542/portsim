import type { ReactNode } from "react";
import type { ComparePortfolio, ExposureDimension, Instrument, Portfolio } from "../../types";
import { fmtMoney } from "../../format";
import { formatWeightInput } from "../dashboard/draft";
import type { ChartTokens } from "../../theme";

export function signedColor(value: number, chart: Pick<ChartTokens, "positive" | "negative">) {
  return value >= 0 ? chart.positive : chart.negative;
}

export function topRows(dim: ExposureDimension | undefined, n = 3) {
  return (dim?.rows ?? []).slice(0, n);
}

export type MetricDir = "high" | "low" | "none";
export type MetricDeltaKind = "money" | "pp";

export interface MetricRow {
  key: string;
  label: string;
  render: (p: ComparePortfolio) => ReactNode;
  numeric?: (p: ComparePortfolio) => number | null;
  dir?: MetricDir;
  delta?: MetricDeltaKind;
}

export interface WhatIfRow {
  instrument: Instrument;
  weight: string;
}

export interface WhatIfState {
  basePortfolioId: string;
  name: string;
  rows: WhatIfRow[];
}

export function formatMetricDelta(diff: number, kind: MetricDeltaKind, currency: string): string {
  if (kind === "money") {
    const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
    return `${sign}${fmtMoney(Math.abs(diff), currency)}`;
  }
  const pp = diff * 100;
  const sign = pp > 0 ? "+" : pp < 0 ? "−" : "";
  return `${sign}${Math.abs(pp).toFixed(2)} pp`;
}

export function isImprovement(diff: number, dir: MetricDir): boolean | null {
  if (dir === "none" || Math.abs(diff) < 1e-12) return null;
  return dir === "high" ? diff > 0 : diff < 0;
}

export function whatIfBaseRows(base: Portfolio): WhatIfRow[] {
  return [...base.holdings]
    .sort((a, b) => b.weight - a.weight)
    .map((h) => ({ instrument: h.instrument, weight: formatWeightInput(h.weight) }));
}

export function whatIfTotal(rows: WhatIfRow[]): number {
  return rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);
}
