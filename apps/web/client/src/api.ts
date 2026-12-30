import type {
  CompareResponse,
  DataStatusResponse,
  ExposureComparisonResponse,
  ExposureDimensionName,
  ExposureResponse,
  HoldingOverviewRequest,
  HoldingOverviewResponse,
  HoldingWeight,
  Instrument,
  ISINCheckResult,
  ISINUpdateResult,
  Portfolio,
  PortfolioInput,
  PortfolioMetaInput,
  ProjectionRequest,
  ProjectionResponse,
  RebalanceCheckResponse,
  RebalancePolicy,
  SearchItem,
  SimulationRequest,
  SimulationResponse,
  PerformanceResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, "network_error", "The server could not be reached. Is the API running?");
  }
  if (!res.ok) {
    let code = "request_failed";
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: { code?: string; message?: string } };
      if (data?.error?.message) message = data.error.message;
      if (data?.error?.code) code = data.error.code;
    } catch {
      // keep generic message
    }
    throw new ApiError(res.status, code, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") search.set(k, String(v));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

// ---------- Instruments & data ----------

export function listInstruments(query = "", includeCash = false): Promise<{ items: Instrument[] }> {
  return api(`/instruments${qs({ query, includeCash: includeCash ? "true" : undefined })}`);
}

export function searchInstruments(q: string): Promise<{ items: SearchItem[]; warnings: string[] }> {
  return api(`/instruments/search${qs({ q })}`);
}

export function addInstrument(body: {
  symbol: string;
  kind?: string;
  isin?: string;
  name?: string;
}): Promise<{ instrument: Instrument; warnings: string[] }> {
  return api("/instruments", jsonInit("POST", body));
}

export function deleteInstrument(id: string): Promise<void> {
  return api(`/instruments/${id}`, { method: "DELETE" });
}

export function checkInstrumentISIN(id: string, isin: string): Promise<ISINCheckResult> {
  return api(`/instruments/${id}/isin/check`, jsonInit("POST", { isin }));
}

export function setInstrumentISIN(id: string, isin: string, confirmMismatch = false): Promise<ISINUpdateResult> {
  return api(`/instruments/${id}/isin`, jsonInit("PUT", { isin, confirmMismatch }));
}

export function refreshInstrument(id: string): Promise<{ warnings: string[] }> {
  return api(`/instruments/${id}/refresh`, { method: "POST" });
}

export function fetchDataStatus(): Promise<DataStatusResponse> {
  return api("/data/status");
}

export function refreshAllData(): Promise<{ warnings: string[] }> {
  return api("/data/refresh", { method: "POST" });
}

export function importComposition(body: {
  instrumentId: string;
  asOfDate?: string;
  csv: string;
}): Promise<{ snapshot: unknown }> {
  return api("/data/imports/etf-composition", jsonInit("POST", body));
}

// ---------- Portfolios ----------

export function fetchPortfolios(): Promise<{ items: Portfolio[] }> {
  return api("/portfolios");
}

export function fetchPortfolio(id: string): Promise<Portfolio> {
  return api(`/portfolios/${id}`);
}

export function createPortfolio(input: PortfolioInput): Promise<Portfolio> {
  return api("/portfolios", jsonInit("POST", input));
}

export function updatePortfolio(id: string, input: PortfolioInput): Promise<Portfolio> {
  return api(`/portfolios/${id}`, jsonInit("PUT", input));
}

export function deletePortfolio(id: string): Promise<void> {
  return api(`/portfolios/${id}`, { method: "DELETE" });
}

export function updatePortfolioMeta(id: string, meta: PortfolioMetaInput): Promise<Portfolio> {
  return api(`/portfolios/${id}/meta`, jsonInit("PATCH", meta));
}

export function duplicatePortfolio(id: string): Promise<Portfolio> {
  return api(`/portfolios/${id}/duplicate`, { method: "POST" });
}

export interface PerformanceParams {
  range?: string;
  from?: string;
  to?: string;
  mode?: string;
  schedule?: string;
  initialCapital?: number;
}

export function fetchPerformance(id: string, params: PerformanceParams = {}): Promise<PerformanceResponse> {
  return api(`/portfolios/${id}/performance${qs({ ...params })}`);
}

export function fetchExposure(id: string): Promise<ExposureResponse> {
  return api(`/portfolios/${id}/exposure`);
}

export function fetchExposureComparison(id: string): Promise<ExposureComparisonResponse> {
  return api(`/portfolios/${id}/exposure/comparison`);
}

export function previewExposure(holdings: HoldingWeight[]): Promise<ExposureResponse> {
  return api("/exposure/preview", jsonInit("POST", { holdings }));
}

export function fetchProjection(id: string, body: ProjectionRequest = {}): Promise<ProjectionResponse> {
  return api(`/portfolios/${id}/projection`, jsonInit("POST", body));
}

export function fetchHoldingOverview(
  id: string,
  instrumentId: string,
  body: HoldingOverviewRequest = {},
): Promise<HoldingOverviewResponse> {
  return api(`/portfolios/${id}/holdings/${instrumentId}/overview`, jsonInit("POST", body));
}

export function fetchProjectionSimulation(id: string, body: SimulationRequest = {}): Promise<SimulationResponse> {
  return api(`/portfolios/${id}/projection/simulation`, jsonInit("POST", body));
}

// ---------- Rebalancing ----------

export function fetchPolicy(id: string): Promise<RebalancePolicy> {
  return api(`/portfolios/${id}/rebalance-policy`);
}

export function savePolicy(id: string, policy: RebalancePolicy): Promise<RebalancePolicy> {
  return api(`/portfolios/${id}/rebalance-policy`, jsonInit("PUT", policy));
}

export function fetchRebalanceCheck(id: string, value?: number): Promise<RebalanceCheckResponse> {
  return api(`/portfolios/${id}/rebalance/check${qs({ value })}`);
}

export function simulateRebalance(id: string, body: { from?: string; to?: string }): Promise<SimulationResponse> {
  return api(`/portfolios/${id}/rebalance/simulate`, jsonInit("POST", body));
}

// ---------- Comparison ----------

export interface CompareRequest {
  portfolioIds: string[];
  range?: string;
  from?: string;
  to?: string;
  initialCapital?: number;
  baseCurrency?: string;
  mode?: string;
  schedule?: string;
  projection?: {
    monthlyContribution: number;
    targetAmount: number;
    years: number;
    lookbackYears: number;
    windowMode?: string;
  };
  whatIf?: {
    basePortfolioId: string;
    name: string;
    holdings: HoldingWeight[];
  };
}

export function comparePortfolios(req: CompareRequest): Promise<CompareResponse> {
  return api("/comparisons", jsonInit("POST", req));
}

export type { ExposureDimensionName };
