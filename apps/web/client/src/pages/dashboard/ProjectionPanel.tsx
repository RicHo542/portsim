import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Skeleton,
  Slider,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import UndoRoundedIcon from "@mui/icons-material/UndoRounded";
import type { EChartsOption } from "echarts";
import { alpha, useTheme } from "@mui/material/styles";
import { fetchProjection } from "../../api";
import type { Portfolio, ProjectionRequest } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtPct, fmtYears, LOOKBACK_OPTIONS } from "../../format";
import EChart from "../../components/EChart";
import StatCard from "../../components/StatCard";
import { ErrorPanel, WarningsAlert } from "../../components/Feedback";
import CommonTimeframeNote from "../../components/CommonTimeframeNote";
import { chartTooltipStyle, useAppTokens, useChartTokens } from "../../theme";
import type { PortfolioDraft } from "./draft";
import GrowthAssumptionsTable from "./GrowthAssumptionsTable";
import RangeOfOutcomes from "./RangeOfOutcomes";

interface Props {
  portfolio: Portfolio;
  draft: PortfolioDraft;
  update: (fn: (d: PortfolioDraft) => PortfolioDraft) => void;
  dirty: boolean;
  onEditSettings: () => void;
  onSave: () => void;
  onRevert: () => void;
  onSaveWhatIf: (monthly: number, years: number) => void;
  savingWhatIf: boolean;
  saving: boolean;
  saveError: string | null;
  savedNotice: string | null;
}

export default function ProjectionPanel({
  portfolio,
  draft,
  update,
  dirty,
  onEditSettings,
  onSave,
  onRevert,
  onSaveWhatIf,
  savingWhatIf,
  saving,
  saveError,
  savedNotice,
}: Props) {
  const theme = useTheme();
  const tokens = useAppTokens();
  const chart = useChartTokens();
  const currency = draft.baseCurrency;
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [simAvailable, setSimAvailable] = useState<boolean | null>(null);
  const [deterministicOpen, setDeterministicOpen] = useState(false);
  const [deterministicTouched, setDeterministicTouched] = useState(false);
  const [whatIfMonthly, setWhatIfMonthly] = useState(portfolio.monthlyContribution);
  const [whatIfYears, setWhatIfYears] = useState(portfolio.targetYears);

  // Keep the what-if controls aligned with saved settings, without resetting them
  // when only growth overrides are saved.
  useEffect(() => {
    setWhatIfMonthly(portfolio.monthlyContribution);
    setWhatIfYears(portfolio.targetYears);
  }, [portfolio.id, portfolio.monthlyContribution, portfolio.targetYears]);

  useEffect(() => {
    setSimAvailable(null);
    setDeterministicOpen(false);
    setDeterministicTouched(false);
  }, [portfolio.id]);

  const initial = Number(draft.initialCapital);
  const monthly = whatIfMonthly;
  const target = Number(draft.targetAmount);
  const years = whatIfYears;
  const whatIfDirty = whatIfMonthly !== portfolio.monthlyContribution || whatIfYears !== portfolio.targetYears;
  const settingsDirty =
    draft.projectionLookbackYears !== portfolio.projectionLookbackYears ||
    draft.projectionWindowMode !== portfolio.projectionWindowMode;
  const windowMode = draft.projectionWindowMode;
  const windowModeLabel = windowMode === "common" ? "Common window" : "Per-holding history";
  const monthlyMax = Math.max(2000, Math.ceil((Math.max(portfolio.monthlyContribution, 500) * 2.5) / 500) * 500);
  const monthlyStep = monthlyMax <= 3000 ? 25 : monthlyMax <= 10000 ? 50 : 100;
  const inputsValid =
    Number.isFinite(initial) &&
    initial >= 0 &&
    Number.isFinite(monthly) &&
    monthly >= 0 &&
    Number.isFinite(target) &&
    target >= 0 &&
    Number.isInteger(years) &&
    years >= 1 &&
    years <= 80;

  const request: ProjectionRequest = {
    initialCapital: initial,
    monthlyContribution: monthly,
    targetAmount: target,
    targetYears: years,
    lookbackYears: draft.projectionLookbackYears,
    windowMode,
    growthOverrides: draft.growthOverrides,
  };
  const deferred = useDeferredValue(request);
  const requestKey = JSON.stringify(deferred);

  const query = useQuery({
    queryKey: ["projection", portfolio.id, portfolio.revision, requestKey],
    queryFn: () => fetchProjection(portfolio.id, deferred),
    enabled: inputsValid,
    retry: false,
    placeholderData: (prev) => prev,
  });

  const data = query.data;
  const valid = data?.valid === true;
  const projectionCurrency = currency;
  const deterministicForced = Boolean(data && (!valid || simAvailable === false));

  // The single-rate projection stays collapsed while a simulation is available.
  // It opens automatically when history invalidates it or when the simulation
  // is unavailable or fails. Manual toggles win until the forced state changes
  // again.
  useEffect(() => {
    if (deterministicTouched) return;
    setDeterministicOpen(deterministicForced);
  }, [deterministicForced, deterministicTouched]);

  useEffect(() => {
    if (deterministicForced) setDeterministicTouched(false);
  }, [deterministicForced]);

  const chartOption = useMemo<EChartsOption>(() => {
    const points = data?.monthlySeries ?? [];
    const targetAmount = data?.inputs.targetAmount ?? 0;
    return {
      animationDuration: 400,
      grid: { left: 8, right: 18, top: 26, bottom: 46, containLabel: true },
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chart.legendText, fontSize: 11 },
      },
      tooltip: {
        trigger: "axis",
        ...chartTooltipStyle(chart),
        formatter: (raw: unknown) => {
          const params = raw as Array<{ axisValue: string; seriesName: string; value: number; marker: string }>;
          if (!params?.length) return "";
          const rows = params
            .map((p) => `<div>${p.marker} ${p.seriesName} <b style="float:right;margin-left:18px">${fmtMoney(Number(p.value), projectionCurrency)}</b></div>`)
            .join("");
          return `<div style="font-weight:700;margin-bottom:4px">${params[0].axisValue}</div>${rows}`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: points.map((p) => p.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chart.axisLine } },
        axisLabel: {
          color: chart.axisLabel,
          fontSize: 11,
          interval: Math.max(0, Math.floor(points.length / 8) - 1),
        },
      },
      yAxis: {
        type: "value",
        scale: false,
        splitLine: { lineStyle: { color: chart.splitLine } },
        axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => fmtCompactMoney(v, projectionCurrency) },
      },
      series: [
        {
          name: "Projected value",
          type: "line",
          data: points.map((p) => p.value),
          showSymbol: false,
          lineStyle: { width: 2.4, color: chart.positive },
          itemStyle: { color: chart.positive },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: alpha(chart.positive, 0.2) },
                { offset: 1, color: alpha(chart.positive, 0.01) },
              ],
            },
          },
        },
        ...(targetAmount > 0
          ? [
              {
                name: "Target",
                type: "line" as const,
                data: points.map(() => targetAmount),
                showSymbol: false,
                lineStyle: { width: 1.6, type: "dashed" as const, color: chart.accent },
                itemStyle: { color: chart.accent },
              },
            ]
          : []),
      ],
    };
  }, [data, projectionCurrency, chart]);

  const setOverride = (instrumentId: string, raw: string, inputEl: HTMLInputElement, previous: number | undefined) => {
    const text = raw.trim().replace(",", ".");
    if (text === "") {
      setOverrideError(null);
      update((d) => {
        const next = { ...d.growthOverrides };
        delete next[instrumentId];
        return { ...d, growthOverrides: next };
      });
      return;
    }
    const value = Number(text);
    if (!Number.isFinite(value) || value <= -100 || value > 1000) {
      setOverrideError("Manual annual returns must be a number greater than -100 and at most 1000 (in percent).");
      inputEl.value = previous != null ? String(Number((previous * 100).toFixed(2))) : "";
      return;
    }
    setOverrideError(null);
    update((d) => ({ ...d, growthOverrides: { ...d.growthOverrides, [instrumentId]: value / 100 } }));
  };

  const commonHistory = data?.commonHistory;
  const commonShort = Boolean(data && !valid && data.inputs.windowMode === "common" && commonHistory && !commonHistory.sufficient);
  const sufficientLookbacks =
    commonShort && commonHistory
      ? LOOKBACK_OPTIONS.filter((o) => (o.value === 0 ? commonHistory.years >= 1 : commonHistory.years >= o.value - 0.09))
      : [];
  const commonAppliedWindow =
    data?.inputs.windowMode === "common" && data.commonHistory?.sufficient
      ? {
          startDate: data.commonHistory.appliedStartDate ?? data.commonHistory.startDate,
          endDate: data.commonHistory.appliedEndDate ?? data.commonHistory.endDate,
          years: data.commonHistory.appliedYears ?? data.commonHistory.years,
        }
      : null;

  return (
    <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
      <Stack spacing={2.25}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", md: "flex-start" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="h6" component="h2">
                Savings target
              </Typography>
              {dirty ? <Chip label="Unsaved changes" size="small" color="warning" /> : <Chip label="Saved" size="small" variant="outlined" />}
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 760 }}>
              Deterministic projection based on each holding's historical annualised growth (CAGR) in {currency}. Starting value, monthly contribution,
              target, horizon, lookback and history window come from Portfolio settings; per-holding growth overrides below are saved with the portfolio.
            </Typography>
          </Box>
          <Stack spacing={1} alignItems={{ xs: "flex-start", md: "flex-end" }} sx={{ flexShrink: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Button size="small" variant="outlined" startIcon={<TuneRoundedIcon />} onClick={onEditSettings}>
                Edit settings
              </Button>
              <Button size="small" startIcon={<UndoRoundedIcon />} onClick={onRevert} disabled={!dirty || saving || savingWhatIf}>
                Revert
              </Button>
              <Button
                size="small"
                variant="contained"
                startIcon={<SaveRoundedIcon />}
                onClick={onSave}
                disabled={!dirty || saving || savingWhatIf || overrideError !== null}
              >
                {saving ? "Saving…" : settingsDirty ? "Save changes" : "Save overrides"}
              </Button>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Tooltip title="Trailing history used for each holding's CAGR in the portfolio base currency. 0 means the longest available window.">
                <Chip label={`${draft.projectionLookbackYears === 0 ? "Max history" : `${draft.projectionLookbackYears}Y lookback`}`} size="small" variant="outlined" />
              </Tooltip>
              <Tooltip title="Common window compares all holdings over the same dates. Per-holding history uses each fund's own available history, which can mix different market periods.">
                <Chip label={windowModeLabel} size="small" variant="outlined" color={windowMode === "common" ? "primary" : "default"} />
              </Tooltip>
              <Tooltip title="Projection duration in years; monthly contributions are added at each month end.">
                <Chip label={`${years || "—"}Y horizon${whatIfDirty ? " · what-if" : ""}`} size="small" variant="outlined" />
              </Tooltip>
            </Stack>
          </Stack>
        </Stack>

        {savedNotice ? (
          <Alert severity="success" sx={{ borderRadius: 1.25 }}>
            {savedNotice}
          </Alert>
        ) : null}
        {saveError ? (
          <Alert severity="error" sx={{ borderRadius: 1.25 }}>
            {saveError}
          </Alert>
        ) : null}
        {dirty ? (
          <Alert severity="info" sx={{ borderRadius: 1.25 }}>
            {settingsDirty
              ? "Lookback and history-window changes preview live. Save changes to store them on the portfolio with the current growth assumptions; other target settings are edited in Portfolio settings."
              : "Overrides preview live. Save overrides to store them on the portfolio; the target settings themselves are edited in Portfolio settings."}
          </Alert>
        ) : null}

        <Box
          sx={{
            border: "1px solid",
            borderColor: whatIfDirty ? alpha(theme.palette.secondary.main, 0.45) : "divider",
            borderRadius: 1.25,
            p: 2,
            bgcolor: whatIfDirty ? alpha(theme.palette.secondary.main, 0.05) : tokens.surfaceMuted,
          }}
        >
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>
                  What-if playground
                </Typography>
                {whatIfDirty ? <Chip label="What-if · not saved" size="small" color="warning" variant="outlined" /> : null}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3 }}>
                Move the sliders to preview a different plan without saving. Use the revert icon to undo what-if changes, or the save icon to store
                the contribution and horizon in Portfolio settings.
              </Typography>
            </Box>
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
              <Tooltip title="Revert what-if sliders to saved settings">
                <span>
                  <IconButton
                    size="small"
                    aria-label="Revert what-if to saved settings"
                    disabled={!whatIfDirty || savingWhatIf}
                    onClick={() => {
                      setWhatIfMonthly(portfolio.monthlyContribution);
                      setWhatIfYears(portfolio.targetYears);
                    }}
                  >
                    <UndoRoundedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Save what-if contribution and horizon to portfolio settings">
                <span>
                  <IconButton
                    size="small"
                    color="primary"
                    aria-label="Save what-if to settings"
                    disabled={!whatIfDirty || savingWhatIf || saving}
                    onClick={() => onSaveWhatIf(whatIfMonthly, whatIfYears)}
                  >
                    {savingWhatIf ? <CircularProgress size={16} /> : <SaveRoundedIcon fontSize="small" />}
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
          </Stack>
          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, mt: 1.5 }}>
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  Monthly contribution
                </Typography>
                <Typography variant="body2" className="tabular" sx={{ fontWeight: 750 }}>
                  {fmtMoney(whatIfMonthly, currency)}
                  <Typography component="span" variant="caption" color="text.secondary">
                    {" "}
                    / month
                  </Typography>
                </Typography>
              </Stack>
              <Slider
                value={whatIfMonthly}
                onChange={(_, value) => setWhatIfMonthly(Array.isArray(value) ? value[0] : value)}
                min={0}
                max={monthlyMax}
                step={monthlyStep}
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => fmtMoney(Number(value), currency)}
                getAriaValueText={(value) => `${fmtMoney(Number(value), currency)} per month`}
                aria-label="What-if monthly contribution"
                sx={{ mt: 0.25 }}
              />
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.disabled">
                  {fmtMoney(0, currency)}
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  {fmtMoney(monthlyMax, currency)}
                </Typography>
              </Stack>
            </Box>
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  Time horizon
                </Typography>
                <Typography variant="body2" className="tabular" sx={{ fontWeight: 750 }}>
                  {whatIfYears}
                  <Typography component="span" variant="caption" color="text.secondary">
                    {" "}
                    years
                  </Typography>
                </Typography>
              </Stack>
              <Slider
                value={whatIfYears}
                onChange={(_, value) => setWhatIfYears(Array.isArray(value) ? value[0] : value)}
                min={1}
                max={80}
                step={1}
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => `${value} yrs`}
                getAriaValueText={(value) => `${value} years`}
                aria-label="What-if time horizon"
                sx={{ mt: 0.25 }}
              />
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.disabled">
                  1 year
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  80 years
                </Typography>
              </Stack>
            </Box>
          </Box>
        </Box>

        {query.isError ? <ErrorPanel title="Could not calculate the projection" error={query.error} onRetry={() => query.refetch()} /> : null}
        {query.isLoading && !data ? (
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" } }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={96} sx={{ borderRadius: 1.25 }} />
            ))}
          </Box>
        ) : null}

        {data ? (
          <RangeOfOutcomes
            portfolioId={portfolio.id}
            revision={portfolio.revision}
            request={{
              initialCapital: initial,
              monthlyContribution: monthly,
              targetAmount: target,
              targetYears: years,
              lookbackYears: draft.projectionLookbackYears,
            }}
            currency={projectionCurrency}
            targetAmount={target}
            deterministicSeries={data.monthlySeries}
            windowMode={windowMode}
            onAvailabilityChange={setSimAvailable}
          />
        ) : null}

        {data ? (
          <Accordion
            expanded={deterministicOpen}
            onChange={(_, next) => {
              setDeterministicTouched(true);
              setDeterministicOpen(next);
            }}
            disableGutters
            sx={{
              border: "1px solid",
              borderColor: valid ? "divider" : alpha(theme.palette.secondary.main, 0.45),
              borderRadius: "8px !important",
              bgcolor: valid ? tokens.surfaceMutedSoft : alpha(theme.palette.secondary.main, 0.05),
              "&:before": { display: "none" },
              overflow: "hidden",
            }}
          >
            <AccordionSummary
              expandIcon={<ExpandMoreRoundedIcon />}
              aria-controls="single-rate-projection-content"
              id="single-rate-projection-header"
              sx={{ px: { xs: 1.5, sm: 2 }, minHeight: 64, "& .MuiAccordionSummary-content": { my: 1.25, minWidth: 0 } }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 750 }}>
                    Single-rate projection
                  </Typography>
                  <Chip label={valid ? "Reference" : "Needs attention"} size="small" color={valid ? "default" : "warning"} variant="outlined" />
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3 }}>
                  {valid
                    ? "Deterministic calculation from one weighted-average growth assumption per holding. Includes required contribution and return, the growth chart and editable CAGR overrides. Opens automatically when the range of outcomes is unavailable."
                    : "The single-rate projection needs attention before it can run. Recommended fixes, history windows and manual overrides are shown below."}
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails sx={{ px: { xs: 1.5, sm: 2 }, pb: 2, pt: 0.5, borderTop: "1px solid", borderColor: "divider" }}>
              <Stack spacing={2.25} sx={{ pt: 1.5 }}>
                {valid ? (
                  <>
            {commonAppliedWindow ? (
              <CommonTimeframeNote
                label="Common timeframe for the single-rate projection"
                startDate={commonAppliedWindow.startDate}
                endDate={commonAppliedWindow.endDate}
                years={commonAppliedWindow.years}
              >
                Applied to every historical holding without a manual override.
              </CommonTimeframeNote>
            ) : null}
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" } }}>
              <StatCard
                label={`Projected value in ${data.inputs.years} years`}
                value={fmtMoney(data.projectedValue, projectionCurrency)}
                hint={
                  data.inputs.targetAmount > 0
                    ? data.surplus >= 0
                      ? `Surplus of ${fmtMoney(data.surplus, projectionCurrency)} over target`
                      : `Shortfall of ${fmtMoney(-data.surplus, projectionCurrency)} against target`
                    : "No target amount set"
                }
                tone={data.inputs.targetAmount > 0 ? (data.surplus >= 0 ? "positive" : "negative") : "default"}
                tip="Illustrative future value from the starting capital, monthly contribution, horizon and weighted-average historical CAGR. It is not a market forecast."
              />
              <StatCard
                label="Assumed growth / year"
                value={data.portfolioGrowth == null ? "—" : fmtPct(data.portfolioGrowth, 2, true)}
                hint={windowMode === "common" ? "Weighted average · common window" : "Weighted average · per-holding history"}
                tone="accent"
                tip={
                  windowMode === "common"
                    ? "Weighted average of each holding's annualised total return over the same common lookback window, using current weights. It differs from the portfolio's historical CAGR."
                    : "Weighted average of each holding's annualised total return over its own history inside the selected lookback, using current weights. This can mix different market periods and differs from the portfolio's historical CAGR."
                }
              />
              <StatCard
                label="Required monthly contribution"
                value={data.inputs.targetAmount > 0 ? fmtMoney(data.requiredMonthlyContribution, projectionCurrency) : "—"}
                hint={
                  data.inputs.targetAmount <= 0
                    ? "Set a target amount to calculate"
                    : data.alreadyOnTrack
                      ? "Already on track with no extra savings"
                      : "To reach the target on time"
                }
                tone={data.alreadyOnTrack ? "positive" : "default"}
                tip="Monthly amount needed to reach the target by the end of the horizon at the assumed growth rate. If you are already on track, no extra contribution is required."
              />
              <StatCard
                label="Required annual return"
                value={data.requiredAnnualReturn == null ? "—" : fmtPct(data.requiredAnnualReturn, 2, true)}
                hint="At the current monthly contribution"
                tip="Annual return that would grow the starting capital plus the current monthly contribution to the target over the selected horizon, solved numerically."
              />
            </Box>

            <WarningsAlert warnings={data.warnings} />
            <WarningsAlert warnings={query.data?.assumptions.map((a) => a.warning).filter((w): w is string => Boolean(w))} severity="info" />

            <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, pt: 1.5, px: 1.5 }}>
              <EChart option={chartOption} height={320} aria-label="Projected portfolio value against target" />
            </Box>

                  </>
                ) : (
                  <Alert severity="warning" sx={{ borderRadius: 1.25 }}>
            {commonShort ? (
              <>
                <b>The common history window is too short for this lookback.</b>{" "}
                {commonHistory && commonHistory.years > 0
                  ? `The longest span shared by the holdings is ${fmtYears(commonHistory.years)} (${fmtDate(commonHistory.startDate)} → ${fmtDate(commonHistory.endDate)}).`
                  : "The holdings have no common price history."}{" "}
                Shorten the lookback, use the longest common window, switch to per-holding history, or enter a manual annual return below.
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                  {sufficientLookbacks.map((o) => (
                    <Button
                      key={o.value}
                      size="small"
                      variant="outlined"
                      onClick={() => update((d) => ({ ...d, projectionLookbackYears: o.value }))}
                    >
                      {o.value === 0 ? "Use longest common window" : `Use ${o.label}`}
                    </Button>
                  ))}
                  <Button
                    size="small"
                    variant="outlined"
                    color="secondary"
                    onClick={() => update((d) => ({ ...d, projectionWindowMode: "per_holding" }))}
                  >
                    Use per-holding history
                  </Button>
                </Stack>
              </>
            ) : (
              <>
                <b>The projection cannot be calculated yet.</b> Some holdings do not have enough history for the selected lookback. Shorten the lookback,
                remove the holding, or enter a manual annual return below.
              </>
            )}
            <Box component="ul" sx={{ m: "6px 0 0", pl: 2.2 }}>
              {data.assumptions
                .filter((a) => !a.used)
                .map((a) => (
                  <li key={a.instrumentId}>
                    {a.symbol}: {a.warning ?? "insufficient history"}
                  </li>
                ))}
            </Box>
                  </Alert>
                )}

                <GrowthAssumptionsTable
                  assumptions={data.assumptions}
                  missingAssumptions={data.missingAssumptions}
                  growthOverrides={draft.growthOverrides}
                  portfolioId={portfolio.id}
                  windowMode={windowMode}
                  overrideError={overrideError}
                  onOverride={setOverride}
                />
              </Stack>
            </AccordionDetails>
          </Accordion>
        ) : null}

        <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
          Projections are arithmetic illustrations, not forecasts. Assumes monthly compounding, end-of-month contributions, nominal amounts and no taxes,
          inflation or fund fees beyond those embedded in historical prices ({data?.calculationVersion ?? "2026.12-v1"}).
        </Typography>
      </Stack>
    </Paper>
  );
}
