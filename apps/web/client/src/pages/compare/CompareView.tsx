import { useMemo } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { EChartsOption } from "echarts";
import { alpha, useTheme } from "@mui/material/styles";
import type { ComparePortfolio, CompareResponse, ProjectionWindowMode } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtPct, fmtYears } from "../../format";
import { chartTooltipStyle, useAppTokens, useChartTokens } from "../../theme";
import EChart from "../../components/EChart";
import AllocationCard from "./AllocationCard";
import MetricTableRow from "./MetricTableRow";
import { signedColor, type MetricDeltaKind, type MetricDir, type MetricRow } from "./compareModel";

function projectionIssue(p: ComparePortfolio): string {
  const proj = p.projection;
  if (!proj || proj.valid) return "";
  if (proj.inputs.windowMode === "common" && proj.commonHistory && !proj.commonHistory.sufficient) {
    const ch = proj.commonHistory;
    if (ch.years > 0) {
      return `only ${fmtYears(ch.years)} of common history (${fmtDate(ch.startDate)} → ${fmtDate(ch.endDate)})${proj.inputs.lookbackYears > 0 ? ` for the ${proj.inputs.lookbackYears}-year lookback` : ""}`;
    }
    return "no common price history across the holdings";
  }
  const details = proj.assumptions
    .filter((a) => !a.used)
    .map((a) => `${a.symbol}: ${a.warning ?? "insufficient history"}`);
  return details.length > 0 ? details.join("; ") : proj.warnings.join(" ") || "history is insufficient for the selected lookback";
}

export default function CompareView({
  data,
  baselineId,
  onBaselineChange,
  lookbackYears,
  windowMode,
  onUseMaxLookback,
  onUsePerHolding,
}: {
  data: CompareResponse;
  baselineId: string;
  onBaselineChange: (id: string) => void;
  lookbackYears: number;
  windowMode: ProjectionWindowMode;
  onUseMaxLookback: () => void;
  onUsePerHolding: () => void;
}) {
  const theme = useTheme();
  const tokens = useAppTokens();
  const chart = useChartTokens();
  const chartOption = useMemo<EChartsOption>(() => {
    const series = data.portfolios.map((p, i) => {
      const color = chart.palette[i % chart.palette.length];
      return {
        name: p.name,
        type: "line" as const,
        data: p.performance.series.map((pt) => [pt.date, Number(pt.value.toFixed(2))]),
        showSymbol: false,
        symbol: "circle",
        symbolSize: 7,
        sampling: "lttb" as const,
        lineStyle: { width: 2.3, color },
        itemStyle: { color },
        emphasis: { focus: "series" as const },
      };
    });
    return {
      animationDuration: 450,
      color: chart.palette,
      legend: {
        top: 0,
        left: 0,
        type: "scroll",
        icon: "roundRect",
        itemWidth: 14,
        itemHeight: 4,
        textStyle: { color: chart.legendText, fontSize: 12 },
      },
      grid: { left: 8, right: 18, top: 46, bottom: 58, containLabel: true },
      tooltip: {
        trigger: "axis",
        ...chartTooltipStyle(chart),
        padding: [10, 12],
        formatter: (raw: unknown) => {
          const params = raw as Array<{ seriesName: string; marker: string; value: [number | string, number] }>;
          if (!params?.length) return "";
          const first = params[0];
          const rawDate = first.value[0];
          const ts = typeof rawDate === "number" ? rawDate : Date.parse(String(rawDate));
          const dateStr = Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : String(rawDate);
          const rows = params
            .map((p) => {
              const val = Array.isArray(p.value) ? p.value[1] : Number(p.value);
              return `<div>${p.marker} ${p.seriesName} <b style="float:right;margin-left:18px">${fmtMoney(val, data.currency)}</b></div>`;
            })
            .join("");
          return `<div style="font-weight:700;margin-bottom:4px">${fmtDate(dateStr)}</div>${rows}`;
        },
      },
      xAxis: {
        type: "time",
        axisLine: { lineStyle: { color: chart.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: "{yyyy}-{MM}" },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value",
        scale: true,
        axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => fmtCompactMoney(v, data.currency) },
        splitLine: { lineStyle: { color: chart.splitLine } },
      },
      dataZoom: [
        { type: "inside", start: 0, end: 100 },
        {
          type: "slider",
          height: 20,
          bottom: 8,
          start: 0,
          end: 100,
          borderColor: "transparent",
          backgroundColor: chart.dataZoomBg,
          fillerColor: chart.dataZoomFiller,
          handleStyle: { color: chart.dataZoomHandle, borderColor: chart.dataZoomHandle },
          moveHandleStyle: { color: chart.dataZoomMoveHandle },
          dataBackground: { lineStyle: { color: chart.dataZoomLine, width: 1 }, areaStyle: { color: chart.dataZoomArea } },
          selectedDataBackground: { lineStyle: { color: chart.dataZoomSelectedLine, width: 1.5 }, areaStyle: { color: chart.dataZoomSelectedArea } },
          textStyle: { color: chart.axisLabel, fontSize: 10 },
        },
      ],
      series,
    };
  }, [data, chart]);

  const cols = data.portfolios;
  const anyProjection = cols.some((p) => p.projection);
  const unavailableProjections = cols.filter((p) => p.projection && !p.projection.valid);
  const effectiveBaselineId = cols.some((p) => p.id === baselineId) ? baselineId : "";
  const projectionYears = cols.find((p) => p.projection)?.projection?.inputs.years;

  const performanceRows: MetricRow[] = [
    {
      key: "endValue",
      label: "End value",
      render: (p) => fmtMoney(p.performance.metrics.endValue, data.currency),
      numeric: (p) => p.performance.metrics.endValue,
      dir: "high",
      delta: "money",
    },
    {
      key: "totalReturn",
      label: "Total return",
      render: (p) => (
        <Typography component="span" className="tabular" sx={{ fontWeight: 700, color: signedColor(p.performance.metrics.totalReturn, chart), fontSize: "0.86rem" }}>
          {fmtPct(p.performance.metrics.totalReturn, 2, true)}
        </Typography>
      ),
      numeric: (p) => p.performance.metrics.totalReturn,
      dir: "high",
      delta: "pp",
    },
    {
      key: "cagr",
      label: "CAGR",
      render: (p) => fmtPct(p.performance.metrics.cagr, 2, true),
      numeric: (p) => p.performance.metrics.cagr,
      dir: "high",
      delta: "pp",
    },
    {
      key: "avgYear",
      label: "Avg calendar year",
      render: (p) => fmtPct(p.performance.metrics.avgAnnualReturn, 2, true),
      numeric: (p) => p.performance.metrics.avgAnnualReturn,
      dir: "high",
      delta: "pp",
    },
    {
      key: "volatility",
      label: "Volatility (ann.)",
      render: (p) => fmtPct(p.performance.metrics.volatility, 2),
      numeric: (p) => p.performance.metrics.volatility,
      dir: "low",
      delta: "pp",
    },
    {
      key: "drawdown",
      label: "Max drawdown",
      render: (p) => <span style={{ color: chart.negative, fontWeight: 650 }}>{fmtPct(p.performance.metrics.maxDrawdown, 2)}</span>,
      numeric: (p) => p.performance.metrics.maxDrawdown,
      dir: "high",
      delta: "pp",
    },
    {
      key: "bestWorst",
      label: "Best / worst year",
      render: (p) =>
        p.performance.metrics.bestYear
          ? `${p.performance.metrics.bestYear} ${fmtPct(p.performance.metrics.bestYearReturn, 1, true)} / ${p.performance.metrics.worstYear} ${fmtPct(p.performance.metrics.worstYearReturn, 1, true)}`
          : "—",
    },
  ];

  const projectionRows: MetricRow[] = [
    {
      key: "projectedValue",
      label: "Projected value",
      render: (p) => (p.projection?.valid ? fmtMoney(p.projection.projectedValue, data.currency) : "—"),
      numeric: (p) => (p.projection?.valid ? p.projection.projectedValue : null),
      dir: "high",
      delta: "money",
    },
    {
      key: "growth",
      label: "Assumed growth / yr",
      render: (p) => (p.projection?.valid && p.projection.portfolioGrowth != null ? fmtPct(p.projection.portfolioGrowth, 2, true) : "—"),
      numeric: (p) => (p.projection?.valid && p.projection.portfolioGrowth != null ? p.projection.portfolioGrowth : null),
      dir: "none",
      delta: "pp",
    },
    {
      key: "requiredMonthly",
      label: "Required monthly",
      render: (p) => (p.projection?.valid ? fmtMoney(p.projection.requiredMonthlyContribution, data.currency) : "—"),
      numeric: (p) =>
        p.projection?.valid && p.projection.inputs.targetAmount > 0 ? p.projection.requiredMonthlyContribution : null,
      dir: "low",
      delta: "money",
    },
    {
      key: "requiredReturn",
      label: "Required annual return",
      render: (p) =>
        p.projection?.valid && p.projection.requiredAnnualReturn != null ? fmtPct(p.projection.requiredAnnualReturn, 2, true) : "—",
      numeric: (p) =>
        p.projection?.valid && p.projection.inputs.targetAmount > 0 && p.projection.requiredAnnualReturn != null
          ? p.projection.requiredAnnualReturn
          : null,
      dir: "low",
      delta: "pp",
    },
    {
      key: "targetStatus",
      label: "Target status",
      render: (p) => {
        if (!p.projection) return "—";
        if (!p.projection.valid) return <span style={{ color: theme.palette.text.secondary }}>Not available</span>;
        if (p.projection.inputs.targetAmount <= 0) return <span style={{ color: theme.palette.text.secondary }}>No target set</span>;
        return (
          <Chip
            label={p.projection.surplus >= 0 ? "On track" : `${fmtMoney(-p.projection.surplus, data.currency)} short`}
            size="small"
            color={p.projection.surplus >= 0 ? "success" : "warning"}
            variant="outlined"
          />
        );
      },
      numeric: (p) => (p.projection?.valid ? p.projection.surplus : null),
      dir: "high",
    },
    {
      key: "projectionWindow",
      label: "History window",
      render: (p) => {
        const proj = p.projection;
        if (!proj) return "—";
        if (!proj.valid) return <span style={{ color: theme.palette.text.secondary, fontWeight: 500 }}>Not enough history</span>;
        if (proj.inputs.windowMode === "per_holding") {
          return (
            <span>
              Per-holding
              <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 500 }}>
                {proj.inputs.lookbackYears === 0 ? "max available per holding" : `up to ${proj.inputs.lookbackYears}y each`}
              </Typography>
            </span>
          );
        }
        const ch = proj.commonHistory;
        if (ch?.appliedStartDate && ch?.appliedEndDate) {
          return (
            <span>
              Common · {fmtYears(ch.appliedYears ?? ch.years)}
              <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 500 }}>
                {fmtDate(ch.appliedStartDate)} → {fmtDate(ch.appliedEndDate)}
              </Typography>
            </span>
          );
        }
        return "Common window";
      },
      dir: "none",
    },
  ];

  return (
    <Stack spacing={2.5}>
      {data.notes.map((n) => (
        <Alert key={n} severity="info" sx={{ borderRadius: 1.25 }}>
          {n}
        </Alert>
      ))}

      <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "baseline" }}>
          <Box>
            <Typography variant="h6" component="h2">
              Growth of {fmtMoney(data.initialCapital, data.currency)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Same starting capital, same period ({fmtDate(data.from)} → {fmtDate(data.to)}), all values in {data.currency}.
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            Drag the range slider or use the mouse wheel to zoom
          </Typography>
        </Stack>
        <EChart option={chartOption} height={390} aria-label="Portfolio comparison growth chart" />
      </Paper>

      <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", md: "center" }} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h6" component="h2">
              Side-by-side metrics
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              Historical performance over the common window{anyProjection ? " and deterministic projections using identical saving inputs" : ""}. Pick a
              baseline to see deltas; best values in each row are shaded green and weakest red.
            </Typography>
          </Box>
          <TextField
            select
            label="Baseline for deltas"
            value={effectiveBaselineId}
            onChange={(e) => onBaselineChange(e.target.value)}
            sx={{ minWidth: 240 }}
          >
            <MenuItem value="">None</MenuItem>
            {cols.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
          <Table size="small" sx={{ minWidth: 680 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ minWidth: 170 }}>Metric</TableCell>
                {cols.map((p, i) => (
                  <TableCell
                    key={p.id}
                    align="right"
                    sx={{ bgcolor: p.id === effectiveBaselineId ? alpha(theme.palette.info.main, 0.045) : undefined }}
                  >
                    <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                      <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: chart.palette[i % chart.palette.length], flexShrink: 0 }} />
                      <span>{p.name}</span>
                      {p.id === "what-if" ? (
                        <Chip label="What-if · not saved" size="small" color="warning" variant="outlined" sx={{ height: 20, fontSize: "0.62rem" }} />
                      ) : null}
                      {p.id === effectiveBaselineId ? (
                        <Chip label="Baseline" size="small" color="info" variant="outlined" sx={{ height: 20, fontSize: "0.62rem" }} />
                      ) : null}
                    </Stack>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {performanceRows.map((row) => (
                <MetricTableRow key={row.key} row={row} cols={cols} baselineId={effectiveBaselineId} currency={data.currency} />
              ))}
              {anyProjection ? (
                <>
                  <TableRow>
                    <TableCell
                      colSpan={cols.length + 1}
                      sx={{
                        bgcolor: tokens.surfaceMutedStrong,
                        fontWeight: 750,
                        fontSize: "0.72rem",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        color: "text.secondary",
                        py: 1,
                      }}
                    >
                      Savings projection · {fmtMoney(data.initialCapital, data.currency)} start · {projectionYears ?? "—"} years
                    </TableCell>
                  </TableRow>
                  {projectionRows.map((row) => (
                    <MetricTableRow key={row.key} row={row} cols={cols} baselineId={effectiveBaselineId} currency={data.currency} />
                  ))}
                  <TableRow>
                    <TableCell colSpan={cols.length + 1} sx={{ color: "text.secondary", fontSize: "0.78rem", whiteSpace: "normal" }}>
                      Projection inputs are shared across portfolios; each portfolio uses its own historical CAGRs in {data.currency} over the history
                      window shown above. A what-if copy inherits its base portfolio's settings and overrides. Missing history invalidates that portfolio's
                      projection rather than extrapolating silently.
                    </TableCell>
                  </TableRow>
                </>
              ) : null}
            </TableBody>
          </Table>
        </TableContainer>
        {anyProjection && unavailableProjections.length > 0 ? (
          <Alert severity="warning" sx={{ mt: 2, borderRadius: 1.25 }}>
            <Typography sx={{ fontWeight: 700, fontSize: "0.88rem" }}>
              Projection unavailable for {unavailableProjections.map((p) => p.name).join(", ")}
            </Typography>
            <Box component="ul" sx={{ m: "6px 0 0", pl: 2.2 }}>
              {unavailableProjections.map((p) => (
                <li key={p.id}>
                  <b>{p.name}:</b> {projectionIssue(p)}
                </li>
              ))}
            </Box>
            <Typography variant="body2" sx={{ mt: 1 }}>
              The projection is not extrapolated from shorter history. Choose Max available for the growth lookback, switch to per-holding history, use
              a shorter lookback, or add manual growth overrides on the portfolio's Savings target tab.
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
              {lookbackYears !== 0 ? (
                <Button size="small" variant="outlined" onClick={onUseMaxLookback}>
                  {windowMode === "common" ? "Use longest common window" : "Use max available lookback"}
                </Button>
              ) : null}
              {windowMode === "common" ? (
                <Button size="small" variant="outlined" color="secondary" onClick={onUsePerHolding}>
                  Use per-holding history
                </Button>
              ) : null}
            </Stack>
          </Alert>
        ) : null}
      </Paper>

      <Box>
        <Typography variant="h6" component="h2">
          Current allocation at a glance
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.75 }}>
          Look-through exposure for the saved holdings of each portfolio. Coverage describes how much of invested assets has classified data.
        </Typography>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", lg: `repeat(${Math.min(cols.length, 4)}, minmax(0,1fr))` } }}>
          {cols.map((p, i) => (
            <AllocationCard key={p.id} cp={p} color={chart.palette[i % chart.palette.length]} />
          ))}
        </Box>
      </Box>
    </Stack>
  );
}
