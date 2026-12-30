import type { ExposureConstraint, Instrument, RebalancePolicy, TargetWeight } from "../../types";
import { formatWeightInput } from "../dashboard/draft";
import { deriveAmounts } from "../../allocation";

export type Dimension = ExposureConstraint["dimension"];

export interface TargetRow {
  instrument: Instrument;
  weight: string;
  isCurrent: boolean;
  canRemove: boolean;
}

export interface ConstraintDraft {
  key: string;
  dimension: Dimension;
  label: string;
  min: string;
  max: string;
}

export interface PolicyDraft {
  schedule: RebalancePolicy["schedule"];
  bandType: RebalancePolicy["bandType"];
  bandValue: string;
  minTrade: string;
  costBps: string;
  rows: TargetRow[];
  constraints: ConstraintDraft[];
}

export const DIMENSIONS: Dimension[] = ["region", "country", "sector", "company"];

export function buildDraft(policy: RebalancePolicy, portfolioHoldings: { instrument: Instrument; weight: number }[], instrumentsById: Map<string, Instrument>): PolicyDraft {
  const policyTargets = policy.targets ?? [];
  const targets = new Map(policyTargets.map((t) => [t.instrumentId, t.weight]));
  const rows: TargetRow[] = [];
  const seen = new Set<string>();
  const sortedHoldings = [...portfolioHoldings].sort((a, b) => b.weight - a.weight);
  for (const h of sortedHoldings) {
    seen.add(h.instrument.id);
    rows.push({
      instrument: h.instrument,
      weight: formatWeightInput(targets.get(h.instrument.id) ?? 0),
      isCurrent: true,
      canRemove: false,
    });
  }
  for (const t of policyTargets) {
    if (seen.has(t.instrumentId)) continue;
    const inst = instrumentsById.get(t.instrumentId);
    if (!inst) continue;
    seen.add(t.instrumentId);
    rows.push({
      instrument: inst,
      weight: formatWeightInput(t.weight),
      isCurrent: false,
      canRemove: true,
    });
  }
  return {
    schedule: policy.schedule,
    bandType: policy.bandType,
    bandValue: String(Number((policy.bandValue * 100).toFixed(4))),
    minTrade: String(policy.minTrade),
    costBps: String(policy.costBps),
    rows,
    constraints: (policy.constraints ?? []).map((c, i) => ({
      key: `constraint-${i}`,
      dimension: c.dimension,
      label: c.label,
      min: c.minWeight != null ? String(Number((c.minWeight * 100).toFixed(4))) : "",
      max: c.maxWeight != null ? String(Number((c.maxWeight * 100).toFixed(4))) : "",
    })),
  };
}

export function targetSum(d: PolicyDraft): number {
  return d.rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
}

export function rowsWithDerivedWeights(rows: TargetRow[], amounts: Record<string, string>): TargetRow[] {
  const derived = deriveAmounts(rows.map((r) => ({ id: r.instrument.id })), amounts);
  return rows.map((r) => ({ ...r, weight: derived.weights[r.instrument.id] ?? "0" }));
}

export function policyErrors(d: PolicyDraft): string[] {
  const errors: string[] = [];
  const sum = targetSum(d);
  if (d.rows.length === 0) errors.push("At least one target weight is required.");
  if (d.rows.some((r) => !Number.isFinite(Number(r.weight)) || Number(r.weight) < 0)) {
    errors.push("Target weights must be zero or positive.");
  }
  if (d.rows.length > 0 && Math.abs(sum - 100) > 0.02) {
    errors.push(`Target weights total ${Number(sum.toFixed(2))}%. They must sum to 100%.`);
  }
  if (d.rows.every((r) => (Number(r.weight) || 0) <= 0)) {
    errors.push("At least one target weight must be above zero.");
  }
  const band = Number(d.bandValue);
  if (d.bandType === "absolute") {
    if (!Number.isFinite(band) || band <= 0 || band > 100) errors.push("The absolute band must be above 0 and at most 100 percentage points.");
  } else if (!Number.isFinite(band) || band <= 0 || band > 1000) {
    errors.push("The relative band must be above 0 and at most 1000%.");
  }
  if (!Number.isFinite(Number(d.minTrade)) || Number(d.minTrade) < 0) errors.push("Minimum trade size must be zero or positive.");
  if (!Number.isFinite(Number(d.costBps)) || Number(d.costBps) < 0 || Number(d.costBps) > 500) {
    errors.push("Cost estimate must be between 0 and 500 basis points.");
  }
  d.constraints.forEach((c, i) => {
    const n = i + 1;
    if (!c.label.trim()) errors.push(`Constraint ${n} needs a label.`);
    const minBlank = c.min.trim() === "";
    const maxBlank = c.max.trim() === "";
    if (minBlank && maxBlank) errors.push(`Constraint ${n} needs a minimum, a maximum, or both.`);
    const min = minBlank ? null : Number(c.min);
    const max = maxBlank ? null : Number(c.max);
    if (min !== null && (!Number.isFinite(min) || min < 0 || min > 100)) errors.push(`Constraint ${n} minimum must be between 0 and 100%.`);
    if (max !== null && (!Number.isFinite(max) || max < 0 || max > 100)) errors.push(`Constraint ${n} maximum must be between 0 and 100%.`);
    if (min !== null && max !== null && Number.isFinite(min) && Number.isFinite(max) && min > max) errors.push(`Constraint ${n} minimum cannot exceed its maximum.`);
  });
  return errors;
}

export function toPayload(portfolioId: string, d: PolicyDraft): RebalancePolicy {
  const targets: TargetWeight[] = d.rows
    .map((r) => ({ instrumentId: r.instrument.id, weight: (Number(r.weight) || 0) / 100 }))
    .filter((t) => t.weight > 0);
  const constraints: ExposureConstraint[] = d.constraints.map((c) => ({
    dimension: c.dimension,
    label: c.label.trim(),
    minWeight: c.min.trim() === "" ? null : Number(c.min) / 100,
    maxWeight: c.max.trim() === "" ? null : Number(c.max) / 100,
  }));
  return {
    portfolioId,
    schedule: d.schedule,
    bandType: d.bandType,
    bandValue: (Number(d.bandValue) || 0) / 100,
    minTrade: Number(d.minTrade) || 0,
    costBps: Number(d.costBps) || 0,
    targets,
    constraints,
  };
}

export function fmtDriftPp(drift: number): string {
  const v = drift * 100;
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(2)} pp`;
}

export function actionChipColor(action: string): "success" | "error" | "default" {
  if (action === "Buy") return "success";
  if (action === "Sell") return "error";
  return "default";
}

export function guardrailChipColor(status: string): "success" | "error" | "warning" {
  if (status === "ok") return "success";
  if (status === "violation") return "error";
  return "warning";
}
