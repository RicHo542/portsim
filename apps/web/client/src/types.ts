export type InstrumentKind = "stock" | "etf" | "other" | "cash";
export type ProjectionWindowMode = "common" | "per_holding";

export interface Instrument {
  id: string;
  kind: InstrumentKind;
  symbol: string;
  name: string;
  isin?: string;
  exchange?: string;
  currency: string;
  provider?: string;
  providerSymbol?: string;
  region?: string;
  country?: string;
  sector?: string;
  companyKey?: string;
}

export interface HoldingWeight {
  instrumentId: string;
  weight: number;
}

export interface PortfolioHolding {
  instrument: Instrument;
  weight: number;
}

export interface Portfolio {
  id: string;
  name: string;
  baseCurrency: string;
  initialCapital: number;
  monthlyContribution: number;
  targetAmount: number;
  targetYears: number;
  projectionLookbackYears: number;
  projectionWindowMode: ProjectionWindowMode;
  growthOverrides: Record<string, number>;
  revision: number;
  favorite: boolean;
  tags: string[];
  holdings: PortfolioHolding[];
  createdAt: string;
  updatedAt: string;
}

export interface PortfolioInput {
  name: string;
  baseCurrency: string;
  initialCapital: number;
  monthlyContribution: number;
  targetAmount: number;
  targetYears: number;
  projectionLookbackYears?: number;
  projectionWindowMode?: ProjectionWindowMode;
  growthOverrides: Record<string, number>;
  revision?: number;
  favorite?: boolean;
  tags?: string[];
  holdings: HoldingWeight[];
}

export interface SeriesPoint {
  date: string;
  value: number;
  drawdown: number;
}

export interface AnnualReturn {
  year: number;
  return: number;
}

export interface PerformanceMetrics {
  startDate: string;
  endDate: string;
  years: number;
  startValue: number;
  endValue: number;
  totalReturn: number;
  cagr: number;
  avgAnnualReturn: number;
  volatility: number;
  maxDrawdown: number;
  bestYear: number;
  bestYearReturn: number;
  worstYear: number;
  worstYearReturn: number;
}

export interface PerformanceResponse {
  currency: string;
  initialCapital: number;
  series: SeriesPoint[];
  annualReturns: AnnualReturn[];
  metrics: PerformanceMetrics;
  warnings: string[];
  mode: string;
  schedule?: string;
  range: string;
  calculationVersion: string;
}

export interface GrowthAssumption {
  instrumentId: string;
  symbol: string;
  name: string;
  kind: InstrumentKind;
  weight: number;
  cagr: number | null;
  source: "historical" | "manual" | "cash" | "missing";
  availableYears: number;
  windowStart?: string;
  windowEnd?: string;
  windowYears?: number;
  sufficient: boolean;
  used: boolean;
  warning?: string;
}

export interface CommonHistoryInfo {
  startDate: string;
  endDate: string;
  years: number;
  requestedYears: number;
  sufficient: boolean;
  appliedStartDate?: string;
  appliedEndDate?: string;
  appliedYears?: number;
}

export interface ProjectionPoint {
  month: number;
  label: string;
  value: number;
}

export interface ProjectionResponse {
  valid: boolean;
  inputs: {
    initialCapital: number;
    monthlyContribution: number;
    targetAmount: number;
    years: number;
    lookbackYears: number;
    windowMode: ProjectionWindowMode;
  };
  commonHistory?: CommonHistoryInfo | null;
  portfolioGrowth: number | null;
  projectedValue: number;
  surplus: number;
  requiredMonthlyContribution: number;
  requiredAnnualReturn: number | null;
  alreadyOnTrack: boolean;
  monthlySeries: ProjectionPoint[];
  assumptions: GrowthAssumption[];
  missingAssumptions: string[];
  warnings: string[];
  calculationVersion: string;
}

export interface ProjectionRequest {
  initialCapital?: number;
  monthlyContribution?: number;
  targetAmount?: number;
  targetYears?: number;
  lookbackYears?: number;
  windowMode?: ProjectionWindowMode;
  growthOverrides?: Record<string, number>;
}

export interface HoldingOverviewRequest {
  lookbackYears?: number;
  windowMode?: ProjectionWindowMode;
  growthOverrides?: Record<string, number>;
}

export interface GrowthPoint {
  date: string;
  value: number;
}

export interface HoldingHistoryStats {
  startDate: string;
  endDate: string;
  years: number;
  cagr: number | null;
  maxDrawdown: number;
  observations: number;
}

export interface YearlyHoldingStats {
  returns: AnnualReturn[];
  average: number;
  bestYear: number;
  bestYearReturn: number;
  worstYear: number;
  worstYearReturn: number;
  positiveYears: number;
  totalYears: number;
  positiveYearShare: number;
}

export interface MonthlyReturnBin {
  from: number;
  to: number;
  count: number;
}

export interface MonthlyHoldingStats {
  average: number;
  bestMonth: number;
  bestMonthLabel: string;
  worstMonth: number;
  worstMonthLabel: string;
  positiveMonths: number;
  totalMonths: number;
  positiveMonthShare: number;
  volatility: number;
  startMonth: string;
  endMonth: string;
  histogram: MonthlyReturnBin[];
}

export interface HoldingAppliedAssumption {
  source: "historical" | "manual" | "cash" | "missing";
  cagr: number | null;
  windowStart?: string;
  windowEnd?: string;
  windowYears?: number;
  availableYears: number;
  windowMode?: ProjectionWindowMode;
  warning?: string;
}

export interface HoldingOverviewResponse {
  instrumentId: string;
  symbol: string;
  name: string;
  kind: InstrumentKind;
  currency: string;
  baseCurrency: string;
  fullHistory: HoldingHistoryStats;
  growth: GrowthPoint[];
  yearly: YearlyHoldingStats;
  monthly: MonthlyHoldingStats;
  applied: HoldingAppliedAssumption;
  warnings: string[];
  calculationVersion: string;
}

export interface SimulationRequest {
  initialCapital?: number;
  monthlyContribution?: number;
  targetAmount?: number;
  targetYears?: number;
  lookbackYears?: number;
}

export interface SimulationInputs {
  initialCapital: number;
  monthlyContribution: number;
  targetAmount: number;
  years: number;
  lookbackYears: number;
  paths: number;
  blockMonths: number;
  rebalanceEveryMonths: number;
}

export interface SimulationWindow {
  startDate: string;
  endDate: string;
  years: number;
  months: number;
}

export interface SimulationPercentilePoint {
  month: number;
  label: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

export interface TerminalStats {
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  min: number;
  max: number;
}

export interface SimulationResponse {
  available: boolean;
  reason?: string;
  inputs: SimulationInputs;
  window?: SimulationWindow;
  monthly: SimulationPercentilePoint[];
  histogram: HistogramBin[];
  terminal?: TerminalStats;
  targetProbability: number | null;
  singleMonthFallback: boolean;
  warnings: string[];
  calculationVersion: string;
}

export interface ExposureContributor {
  instrumentId: string;
  symbol: string;
  name: string;
  weight: number;
}

export interface ExposureRow {
  label: string;
  weight: number;
  contributors?: ExposureContributor[];
}

export interface ExposureDimension {
  coverage: number;
  unknownWeight: number;
  rows: ExposureRow[];
}

export interface SnapshotInfo {
  instrumentId: string;
  symbol: string;
  name: string;
  asOfDate?: string;
  source?: string;
  holdingsCoverage: number;
  portfolioWeight: number;
}

export type ExposureDimensionName = "region" | "country" | "sector" | "company" | "assetClass";

export interface ExposureResponse {
  totalWeight: number;
  investedWeight: number;
  cashWeight: number;
  dimensions: Record<ExposureDimensionName, ExposureDimension>;
  snapshots: SnapshotInfo[];
  warnings: string[];
}

export interface ExposureComparisonResponse {
  current: ExposureResponse;
  target?: ExposureResponse;
  currentGuardrails: ConstraintEvaluation[];
  targetGuardrails: ConstraintEvaluation[];
  warnings: string[];
}

export interface PortfolioMetaInput {
  favorite?: boolean;
  tags?: string[];
}

export interface TargetWeight {
  instrumentId: string;
  weight: number;
}

export interface ExposureConstraint {
  id?: string;
  dimension: "region" | "country" | "sector" | "company";
  label: string;
  minWeight?: number | null;
  maxWeight?: number | null;
}

export interface RebalancePolicy {
  portfolioId: string;
  schedule: "monthly" | "quarterly" | "semiannual" | "annual";
  bandType: "absolute" | "relative";
  bandValue: number;
  minTrade: number;
  costBps: number;
  targets: TargetWeight[];
  constraints: ExposureConstraint[];
}

export interface RebalanceRow {
  instrumentId: string;
  symbol: string;
  name: string;
  kind: InstrumentKind;
  currentWeight: number;
  targetWeight: number;
  drift: number;
  breached: boolean;
  action: "Buy" | "Sell" | "Hold";
  tradeAmount: number;
  approxShares?: number;
  belowMinimum: boolean;
}

export interface ConstraintEvaluation {
  constraint: ExposureConstraint;
  actualWeight: number;
  unknownWeight: number;
  coverage: number;
  status: "ok" | "violation" | "unverified";
  message: string;
}

export interface RebalanceCheckResponse {
  currency: string;
  value: number;
  asOf: string;
  schedule: string;
  bandType: string;
  bandValue: number;
  minTrade: number;
  costBps: number;
  rows: RebalanceRow[];
  breached: boolean;
  breachedRows: string[];
  nextReviewDate: string;
  lastReviewDate: string;
  totalTurnover: number;
  estimatedCost: number;
  warnings: string[];
  targetGuardrails: ConstraintEvaluation[];
  currentGuardrails: ConstraintEvaluation[];
  targetExposureWarnings: string[];
}

export interface RebalanceTrade {
  instrumentId: string;
  symbol: string;
  name: string;
  action: "Buy" | "Sell";
  amount: number;
  weightBefore: number;
  weightTarget: number;
}

export interface RebalanceEvent {
  date: string;
  value: number;
  maxDriftBefore: number;
  breachedRows: string[];
  turnover: number;
  estimatedCost: number;
  trades: RebalanceTrade[];
}

export interface FinalWeight {
  instrumentId: string;
  symbol: string;
  name: string;
  weight: number;
  targetWeight: number;
  drift: number;
}

export interface SimulationPoint {
  date: string;
  maxDrift: number;
  value: number;
}

export interface SimulationResponse {
  currency: string;
  initialValue: number;
  from: string;
  to: string;
  schedule: string;
  bandType: "absolute" | "relative";
  bandValue: number;
  series: SimulationPoint[];
  events: RebalanceEvent[];
  summary: {
    startValue: number;
    endValue: number;
    rebalanceCount: number;
    totalTurnover: number;
    estimatedCost: number;
    finalMaxDrift: number;
    averageDaysBetween?: number | null;
  };
  finalWeights: FinalWeight[];
  warnings: string[];
}

export interface ComparePortfolio {
  id: string;
  name: string;
  baseCurrency: string;
  performance: PerformanceResponse;
  exposure: ExposureResponse;
  projection?: ProjectionResponse;
}

export interface CompareResponse {
  currency: string;
  range: string;
  from: string;
  to: string;
  initialCapital: number;
  portfolios: ComparePortfolio[];
  notes: string[];
  calculationVersion: string;
}

export interface DataStatusItem {
  instrument: Instrument;
  barCount: number;
  firstDate?: string;
  lastDate?: string;
  lastFetched?: string;
  snapshotDate?: string;
  snapshotSource?: string;
  snapshotCoverage?: number;
  holdingsComplete?: boolean;
  snapshotFetched?: string;
  compositionStatus?: "loaded" | "missing_isin" | "not_loaded";
}

export interface ISINMatch {
  matched: boolean;
  tickerMatched: boolean;
  nameScore: number;
  basis?: string;
}

export interface ISINProfileListing {
  code: string;
  exchange: string;
  currency: string;
  ticker: string;
  reuters?: string;
}

export interface ISINProfile {
  isin: string;
  name: string;
  ticker: string;
  listings: ISINProfileListing[];
}

export interface ISINCheckResult {
  instrumentId: string;
  isin: string;
  valid: boolean;
  found: boolean;
  profile?: ISINProfile;
  match: ISINMatch;
  message?: string;
  error?: string;
}

export interface ISINUpdateResult {
  instrument: Instrument;
  warnings: string[];
  check: ISINCheckResult;
}

export interface DataStatusResponse {
  instruments: DataStatusItem[];
  warnings: string[];
}

export interface SearchItem {
  symbol: string;
  name: string;
  kind: InstrumentKind;
  exchange?: string;
  isin?: string;
  source: "local" | "yahoo" | "justetf";
  instrumentId?: string;
  currency?: string;
}
