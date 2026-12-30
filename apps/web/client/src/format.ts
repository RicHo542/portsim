export const CURRENCIES = ["EUR", "USD", "GBP", "CHF"] as const;

export function currencySymbol(currency: string): string {
  switch (currency) {
    case "EUR":
      return "€";
    case "USD":
      return "$";
    case "GBP":
      return "£";
    case "CHF":
      return "CHF ";
    default:
      return currency + " ";
  }
}

export function fmtMoney(value: number | null | undefined, currency = "EUR", digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const d = abs >= 1000 && digits === 0 ? 0 : digits;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(value);
}

export function fmtCompactMoney(value: number | null | undefined, currency = "EUR"): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function fmtNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

/** Formats a fraction (0.072 → 7.20%). */
export function fmtPct(value: number | null | undefined, digits = 2, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const pct = value * 100;
  const sign = signed && pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(digits)}%`;
}

/** Formats a portfolio weight (0.64 → 64.0%). */
export function fmtWeightPct(weight: number | null | undefined, digits = 1): string {
  return fmtPct(weight, digits);
}

/** Formats a fraction in percentage points without the % sign (0.05 → 5.00). */
export function toPct(value: number | null | undefined, digits = 2): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return Number((value * 100).toFixed(digits));
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.length <= 10 ? value + "T00:00:00Z" : value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
}

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function fmtYears(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value >= 10) return `${value.toFixed(0)} yrs`;
  return `${value.toFixed(1)} yrs`;
}

export function numOr(value: string, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function instrumentKindLabel(kind: string): string {
  switch (kind) {
    case "etf":
      return "ETF";
    case "stock":
      return "Stock";
    case "other":
      return "Other";
    case "cash":
      return "Cash";
    default:
      return kind;
  }
}

export const SCHEDULE_LABELS: Record<string, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  semiannual: "Semi-annual",
  annual: "Annual",
};

export const DIMENSION_LABELS: Record<string, string> = {
  region: "Region",
  country: "Country",
  sector: "Sector",
  company: "Company",
};

export const RANGE_OPTIONS = ["1Y", "3Y", "5Y", "10Y", "MAX"] as const;
export type RangeOption = (typeof RANGE_OPTIONS)[number] | "CUSTOM";

export const LOOKBACK_OPTIONS = [
  { value: 3, label: "3 years" },
  { value: 5, label: "5 years" },
  { value: 10, label: "10 years" },
  { value: 0, label: "Max available" },
];
