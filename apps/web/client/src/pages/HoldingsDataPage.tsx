import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Chip,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import { alpha, useTheme } from "@mui/material/styles";
import { fetchHoldingOverview } from "../api";
import type { PortfolioHolding, ProjectionWindowMode } from "../types";
import { fmtPct, fmtWeightPct, fmtYears, instrumentKindLabel } from "../format";
import { ErrorPanel } from "../components/Feedback";
import HoldingOverviewPanel from "./dashboard/HoldingOverviewPanel";
import { usePortfolioOutlet } from "./PortfolioLayout";

function fmtMonthYear(iso: string | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

function SummaryStat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", lineHeight: 1.25, fontSize: "0.6rem" }}>
        {label}
      </Typography>
      <Typography className="tabular" sx={{ display: "block", fontWeight: 750, fontSize: "0.92rem", lineHeight: 1.3, mt: 0.2 }}>
        {value}
      </Typography>
      {sub ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.3, mt: 0.1 }}>
          {sub}
        </Typography>
      ) : null}
    </Box>
  );
}

function SummarySkeleton() {
  return <Skeleton variant="text" width={64} height={22} sx={{ transform: "none" }} />;
}

function HoldingAccordionRow({
  portfolioId,
  holding,
  revision,
  lookbackYears,
  windowMode,
  growthOverrides,
  expanded,
  onToggle,
}: {
  portfolioId: string;
  holding: PortfolioHolding;
  revision: number;
  lookbackYears: number;
  windowMode: ProjectionWindowMode;
  growthOverrides: Record<string, number>;
  expanded: boolean;
  onToggle: (next: boolean) => void;
}) {
  const theme = useTheme();
  const inst = holding.instrument;
  const body = { lookbackYears, windowMode, growthOverrides };
  const requestKey = JSON.stringify(body);
  const query = useQuery({
    queryKey: ["holding-overview", portfolioId, inst.id, revision, requestKey],
    queryFn: () => fetchHoldingOverview(portfolioId, inst.id, body),
    retry: false,
  });
  const overview = query.data;
  const isCash = inst.kind === "cash";
  const applied = overview?.applied;
  const full = overview?.fullHistory;
  const windowModeLabel = windowMode === "common" ? "Common" : "Per-holding";

  let appliedValue: ReactNode = <SummarySkeleton />;
  let appliedSub: ReactNode = "Loading…";
  if (overview && applied) {
    if (applied.source === "historical") {
      appliedValue = applied.cagr == null ? "—" : fmtPct(applied.cagr, 2, true);
      appliedSub = "Historical CAGR";
    } else if (applied.source === "manual") {
      appliedValue = applied.cagr == null ? "—" : fmtPct(applied.cagr, 2, true);
      appliedSub = "Manual override";
    } else if (applied.source === "cash") {
      appliedValue = fmtPct(0, 2, true);
      appliedSub = "Cash · 0%";
    } else {
      appliedValue = "—";
      appliedSub = "Missing history";
    }
  } else if (query.isError) {
    appliedValue = "—";
    appliedSub = "Could not load";
  }

  let availableValue: ReactNode = <SummarySkeleton />;
  let availableSub: ReactNode = "Loading…";
  if (overview && full) {
    if (isCash) {
      availableValue = "—";
      availableSub = "Cash position";
    } else if (full.startDate && full.endDate) {
      availableValue = fmtYears(full.years);
      availableSub = `${fmtMonthYear(full.startDate)} → ${fmtMonthYear(full.endDate)}`;
    } else {
      availableValue = "—";
      availableSub = "No usable history";
    }
  } else if (query.isError) {
    availableValue = "—";
    availableSub = "Could not load";
  }

  const fullCagrValue = overview ? (full?.cagr == null ? "—" : fmtPct(full.cagr, 2, true)) : <SummarySkeleton />;
  const fullCagrSub = overview
    ? isCash
      ? "No market history"
      : full && full.observations > 0
        ? `Max drawdown ${fmtPct(full.maxDrawdown, 1)}`
        : "No usable history"
    : query.isError
      ? "—"
      : "Loading…";

  let windowValue: ReactNode = <SummarySkeleton />;
  let windowSub: ReactNode = "Loading…";
  if (overview && applied) {
    if (applied.source === "historical" && applied.windowStart && applied.windowEnd) {
      windowValue = fmtYears(applied.windowYears);
      windowSub = `${windowModeLabel} · ${fmtMonthYear(applied.windowStart)} → ${fmtMonthYear(applied.windowEnd)}`;
    } else if (applied.source === "manual") {
      windowValue = "Manual";
      windowSub = "No historical window";
    } else if (applied.source === "cash") {
      windowValue = "—";
      windowSub = "No market history";
    } else {
      windowValue = "—";
      windowSub = "Not available";
    }
  } else if (query.isError) {
    windowValue = "—";
    windowSub = "Could not load";
  }

  return (
    <Accordion
      expanded={expanded}
      onChange={(_, next) => onToggle(next)}
      disableGutters
      sx={{
        "&:before": { display: "none" },
        borderColor: expanded ? alpha(theme.palette.primary.main, 0.35) : "divider",
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreRoundedIcon />}
        aria-label={`${expanded ? "Collapse" : "Expand"} holding history for ${inst.symbol}`}
        aria-controls={`holding-${inst.id}-details`}
        id={`holding-${inst.id}-header`}
        sx={{
          px: { xs: 1.5, md: 2.25 },
          py: 0.75,
          minHeight: 76,
          "& .MuiAccordionSummary-content": { my: 1, minWidth: 0 },
        }}
      >
        <Box
          sx={{
            display: "grid",
            gap: { xs: 1, md: 1.75 },
            gridTemplateColumns: { xs: "1fr 1fr", md: "minmax(220px, 1.75fr) repeat(4, minmax(0, 1fr))" },
            alignItems: "center",
            width: "100%",
            pr: { xs: 0.5, md: 1 },
          }}
        >
          <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" }, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: "0.92rem", lineHeight: 1.3 }} noWrap title={inst.name}>
              {inst.name}
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
              <Chip label={inst.symbol} size="small" variant="outlined" sx={{ height: 21, fontSize: "0.68rem" }} />
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                {instrumentKindLabel(inst.kind)} · {fmtWeightPct(holding.weight, 1)} of portfolio
              </Typography>
            </Stack>
          </Box>
          <SummaryStat label="Available history" value={availableValue} sub={availableSub} />
          <SummaryStat label="Full-history CAGR" value={fullCagrValue} sub={fullCagrSub} />
          <SummaryStat label="Applied projection CAGR" value={appliedValue} sub={appliedSub} />
          <SummaryStat label="Applied window" value={windowValue} sub={windowSub} />
        </Box>
      </AccordionSummary>
      <AccordionDetails id={`holding-${inst.id}-details`} sx={{ p: 0, borderTop: "1px solid", borderColor: "divider" }}>
        {!expanded ? null : query.isLoading && !overview ? (
          <Box sx={{ p: { xs: 1.5, md: 2.25 } }}>
            <Skeleton variant="text" width={260} height={28} />
            <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, mt: 1.25 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={68} sx={{ borderRadius: 1 }} />
              ))}
            </Box>
            <Skeleton variant="rounded" height={240} sx={{ mt: 1.5, borderRadius: 1 }} />
          </Box>
        ) : query.isError && !overview ? (
          <Box sx={{ p: 2 }}>
            <ErrorPanel title={`Could not load position overview for ${inst.symbol}`} error={query.error} onRetry={() => query.refetch()} />
          </Box>
        ) : overview ? (
          <HoldingOverviewPanel data={overview} />
        ) : null}
      </AccordionDetails>
    </Accordion>
  );
}

export default function HoldingsDataPage() {
  const { portfolio } = usePortfolioOutlet();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("holding");
  const [expanded, setExpanded] = useState<string | false>(requested ?? false);

  useEffect(() => {
    setExpanded(requested ?? false);
  }, [portfolio.id, requested]);

  const handleToggle = (instrumentId: string, next: boolean) => {
    const value: string | false = next ? instrumentId : false;
    setExpanded(value);
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (value) params.set("holding", value);
        else params.delete("holding");
        return params;
      },
      { replace: true },
    );
  };

  const windowModeLabel = portfolio.projectionWindowMode === "common" ? "Common window" : "Per-holding history";

  return (
    <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", md: "flex-start" }}>
        <Box>
          <Typography variant="h6" component="h2">
            Holdings &amp; history
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 780 }}>
            Full available price and FX history for every position in {portfolio.baseCurrency}: applied and full-history CAGR, applied lookback window, growth
            chart, calendar-year returns and the distribution of monthly returns. Expand a holding to inspect its statistics.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
          <Chip
            label={`${portfolio.projectionLookbackYears === 0 ? "Max history" : `${portfolio.projectionLookbackYears}Y lookback`}`}
            size="small"
            variant="outlined"
          />
          <Chip
            label={windowModeLabel}
            size="small"
            variant="outlined"
            color={portfolio.projectionWindowMode === "common" ? "primary" : "default"}
          />
        </Stack>
      </Stack>

      <Stack spacing={1.25} sx={{ mt: 2.25 }}>
        {portfolio.holdings.map((holding) => (
          <HoldingAccordionRow
            key={holding.instrument.id}
            portfolioId={portfolio.id}
            holding={holding}
            revision={portfolio.revision}
            lookbackYears={portfolio.projectionLookbackYears}
            windowMode={portfolio.projectionWindowMode}
            growthOverrides={portfolio.growthOverrides}
            expanded={expanded === holding.instrument.id}
            onToggle={(next) => handleToggle(holding.instrument.id, next)}
          />
        ))}
      </Stack>

      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2, lineHeight: 1.55 }}>
        All figures use stored daily adjusted closes converted to {portfolio.baseCurrency} with daily FX, or month-end values for monthly returns. Available
        history and full-history CAGR always use the complete stored history; the applied window follows the saved projection lookback and history-window
        setting ({portfolio.projectionLookbackYears === 0 ? "Max available" : `${portfolio.projectionLookbackYears} years`},{" "}
        {windowModeLabel.toLowerCase()}). Change those in Portfolio settings. Cash is assumed to return 0% in the base currency.
      </Typography>
    </Paper>
  );
}
