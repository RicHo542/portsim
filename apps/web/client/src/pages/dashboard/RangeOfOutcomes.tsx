import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Chip,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { alpha, useTheme } from "@mui/material/styles";
import { fetchProjectionSimulation } from "../../api";
import type { ProjectionPoint, ProjectionWindowMode, SimulationRequest } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtNumber, fmtPct, fmtYears } from "../../format";
import EChart from "../../components/EChart";
import StatCard from "../../components/StatCard";
import { ErrorPanel, WarningsAlert } from "../../components/Feedback";
import CommonTimeframeNote from "../../components/CommonTimeframeNote";
import { useAppTokens, useChartTokens } from "../../theme";
import BootstrapInfoDialog from "./BootstrapInfoDialog";
import { fanChartOption, histogramOption } from "./rangeCharts";

interface Props {
  portfolioId: string;
  revision: number;
  request: SimulationRequest;
  currency: string;
  targetAmount: number;
  deterministicSeries: ProjectionPoint[];
  windowMode: ProjectionWindowMode;
  /** Reports whether the simulation is usable; false on simulation errors, null while loading. */
  onAvailabilityChange?: (available: boolean | null) => void;
}

export default function RangeOfOutcomes({
  portfolioId,
  revision,
  request,
  currency,
  targetAmount,
  deterministicSeries,
  windowMode,
  onAvailabilityChange,
}: Props) {
  const theme = useTheme();
  const tokens = useAppTokens();
  const chart = useChartTokens();
  const [infoOpen, setInfoOpen] = useState(false);
  const requestKey = JSON.stringify(request);
  const [debouncedKey, setDebouncedKey] = useState(requestKey);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedKey(requestKey), 350);
    return () => window.clearTimeout(handle);
  }, [requestKey]);

  const debouncedRequest = useMemo(() => JSON.parse(debouncedKey) as SimulationRequest, [debouncedKey]);
  const query = useQuery({
    queryKey: ["projection-simulation", portfolioId, revision, debouncedKey],
    queryFn: () => fetchProjectionSimulation(portfolioId, debouncedRequest),
    retry: false,
    placeholderData: (prev) => prev,
  });
  const sim = query.data;

  // Let the parent decide whether the deterministic fallback should open
  // automatically when the simulation is unavailable or fails.
  useEffect(() => {
    if (!onAvailabilityChange) return;
    if (query.isError && !sim) {
      onAvailabilityChange(false);
      return;
    }
    if (sim) {
      onAvailabilityChange(sim.available);
      return;
    }
    onAvailabilityChange(null);
  }, [onAvailabilityChange, sim, query.isError]);

  const fanOption = useMemo(
    () => (sim?.available && sim.monthly.length > 0 ? fanChartOption(sim, deterministicSeries, currency, targetAmount, chart) : null),
    [sim, deterministicSeries, currency, targetAmount, chart],
  );
  const histOption = useMemo(
    () => (sim?.available && sim.histogram.length > 0 ? histogramOption(sim, currency, targetAmount, chart) : null),
    [sim, currency, targetAmount, chart],
  );

  const chance = sim?.targetProbability;
  const usingPrev = query.isPlaceholderData;
  const noCommonHistory = Boolean(sim && !sim.available);

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: alpha(theme.palette.primary.main, 0.25),
        borderRadius: 1.25,
        p: { xs: 1.5, sm: 2 },
        bgcolor: tokens.surfaceMuted,
      }}
    >
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 750 }}>
              Range of outcomes
            </Typography>
            <Chip label="Historical bootstrap" size="small" color="primary" variant="outlined" />
            <Tooltip title="How the range of outcomes is calculated">
              <IconButton
                size="small"
                aria-label="How the range of outcomes is calculated"
                onClick={() => setInfoOpen(true)}
                sx={{ ml: -0.25 }}
              >
                <InfoOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {query.isFetching ? <Chip label="Updating…" size="small" variant="outlined" /> : null}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3, maxWidth: 820 }}>
            Many alternative paths built by re-ordering actual joint monthly returns from history, with your contributions and annual rebalancing. This is a
            range based on past volatility, not a forecast.
            {windowMode === "per_holding"
              ? " The deterministic assumptions below use per-holding history; the simulation always uses the common window for the selected lookback."
              : ""}
          </Typography>
        </Box>
      </Stack>

      {sim?.available && sim.window ? (
        <Box sx={{ mt: 1.5 }}>
          <CommonTimeframeNote
            label="Common timeframe for this simulation"
            startDate={sim.window.startDate}
            endDate={sim.window.endDate}
            years={sim.window.years}
          >
            {fmtNumber(sim.window.months, 0)} common monthly returns are sampled by all holdings.
          </CommonTimeframeNote>
        </Box>
      ) : null}

      {query.isError && !sim ? (
        <Box sx={{ mt: 1.5 }}>
          <ErrorPanel title="Could not calculate the range of outcomes" error={query.error} onRetry={() => query.refetch()} />
        </Box>
      ) : query.isLoading && !sim ? (
        <Box sx={{ mt: 1.5 }}>
          <Box sx={{ display: "grid", gap: 1.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0,1fr))" } }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: 1.25 }} />
            ))}
          </Box>
          <Skeleton variant="rounded" height={330} sx={{ mt: 1.5, borderRadius: 1.25 }} />
        </Box>
      ) : sim ? (
        <Box sx={{ mt: 1.5, opacity: usingPrev ? 0.72 : 1, transition: "opacity 160ms ease" }}>
          {noCommonHistory ? (
            <Alert severity="info" sx={{ borderRadius: 1.25 }}>
              <b>Range of outcomes unavailable.</b> {sim.reason ?? "There is not enough common history across the holdings for this lookback."}
              <Box component="span" sx={{ display: "block", mt: 0.5 }}>
                The single-rate projection below still works. Manual CAGR overrides affect only that deterministic plan; the simulation needs actual common
                monthly price history for every holding.
              </Box>
            </Alert>
          ) : (
            <>
              <WarningsAlert warnings={sim.warnings} severity="info" />
              <Box sx={{ display: "grid", gap: 1.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0,1fr))" }, mt: sim.warnings.length > 0 ? 1.25 : 0 }}>
                <StatCard
                  label="Median outcome"
                  value={sim.terminal ? fmtMoney(sim.terminal.p50, currency) : "—"}
                  hint={`After ${sim.inputs.years} years · ${fmtNumber(sim.inputs.paths, 0)} simulated paths`}
                  tone="positive"
                  tip="The middle value of all simulated ending values: half of the paths finish above and half below it. Volatility usually pulls the median below the smooth deterministic line."
                />
                <StatCard
                  label="Typical range · 10th–90th"
                  value={sim.terminal ? `${fmtCompactMoney(sim.terminal.p10, currency)} – ${fmtCompactMoney(sim.terminal.p90, currency)}` : "—"}
                  hint="80% of simulated outcomes end inside this range"
                  tone="accent"
                  tip="The 10th and 90th percentiles of ending values. One in ten paths ends below the low value and one in ten above the high value."
                />
                <StatCard
                  label="Chance to reach target"
                  value={targetAmount > 0 && chance != null ? fmtPct(chance, 0) : "—"}
                  hint={
                    targetAmount > 0 && sim.terminal
                      ? `${fmtPct(chance ?? 0, 0)} of paths end at or above ${fmtCompactMoney(targetAmount, currency)}`
                      : "Set a target amount to calculate"
                  }
                  tone={targetAmount > 0 && (chance ?? 0) >= 0.5 ? "positive" : "default"}
                  tip="Share of simulated paths whose ending value at the horizon is at least the target amount."
                />
              </Box>

              {fanOption ? (
                <Box sx={{ mt: 1.75, border: "1px solid", borderColor: "divider", borderRadius: 1.25, bgcolor: "background.paper", p: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      Simulated value range
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Shaded bands: 25th–75th and 10th–90th percentiles
                    </Typography>
                  </Stack>
                  <EChart option={fanOption} height={340} aria-label="Range of outcomes fan chart with percentile bands and deterministic plan" />
                </Box>
              ) : null}

              {histOption ? (
                <Box sx={{ mt: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.25, bgcolor: "background.paper", p: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      Ending value distribution · after {sim.inputs.years} years
                    </Typography>
                    {targetAmount > 0 ? (
                      <Typography variant="caption" color="text.secondary">
                        Dashed line marks the target
                      </Typography>
                    ) : null}
                  </Stack>
                  <EChart option={histOption} height={230} aria-label="Histogram of simulated ending values" />
                </Box>
              ) : null}

              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.25, lineHeight: 1.5 }}>
                {sim.window ? (
                  <>
                    Method: {fmtNumber(sim.inputs.paths, 0)} complete {sim.inputs.years}-year paths; each month draws{" "}
                    {sim.inputs.blockMonths > 1
                      ? `${sim.inputs.blockMonths}-month blocks of historical months (with replacement)`
                      : "one historical month (with replacement)"}
                    , applying that same month's return to every holding. Window: {fmtDate(sim.window.startDate)} → {fmtDate(sim.window.endDate)} (
                    {fmtYears(sim.window.years)}, {sim.window.months} monthly returns, always a common window). Contributions are invested by saved weights
                    and the portfolio is rebalanced to saved weights every {sim.inputs.rebalanceEveryMonths} months. Manual CAGR overrides affect only the
                    deterministic line; the simulation uses actual historical returns ({sim.calculationVersion}).
                  </>
                ) : (
                  <>Manual CAGR overrides affect only the deterministic projection; the simulation uses actual historical monthly returns.</>
                )}
              </Typography>
            </>
          )}
        </Box>
      ) : null}



      <BootstrapInfoDialog
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        sim={sim}
        currency={currency}
        targetAmount={targetAmount}
        chance={chance}
      />
    </Box>
  );
}
