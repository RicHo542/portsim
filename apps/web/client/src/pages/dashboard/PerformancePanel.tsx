import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import type { EChartsOption } from "echarts";
import { fetchPerformance } from "../../api";
import type { Portfolio } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtPct, fmtWeightPct } from "../../format";
import EChart from "../../components/EChart";
import StatCard from "../../components/StatCard";
import { ErrorPanel, WarningsAlert } from "../../components/Feedback";
import CommonTimeframeNote from "../../components/CommonTimeframeNote";
import { CHART_COLORS, NEGATIVE, POSITIVE } from "../../theme";
import FilterBar, { axisDate, axisMoney, type RangeChoice } from "./PerformanceFilterBar";

export default function PerformancePanel({ portfolio }: { portfolio: Portfolio }) {
  const [range, setRange] = useState<RangeChoice>("5Y");
  const [mode, setMode] = useState<"buy_and_hold" | "rebalanced">("buy_and_hold");
  const [schedule, setSchedule] = useState("annual");
  const [customFrom, setCustomFrom] = useState("2020-01-01");
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));
  const startingValue = portfolio.initialCapital > 0 ? portfolio.initialCapital : 10000;
  const usingFallbackStart = portfolio.initialCapital <= 0;

  const customReady = range !== "CUSTOM" || (Boolean(customFrom) && Boolean(customTo) && customFrom <= customTo);

  const perf = useQuery({
    queryKey: ["performance", portfolio.id, portfolio.revision, startingValue, range, customFrom, customTo, mode, schedule],
    queryFn: () =>
      fetchPerformance(portfolio.id, {
        range,
        from: range === "CUSTOM" ? customFrom : undefined,
        to: range === "CUSTOM" ? customTo : undefined,
        mode,
        schedule: mode === "rebalanced" ? schedule : undefined,
        initialCapital: startingValue,
      }),
    enabled: customReady,
    retry: false,
    placeholderData: (prev) => prev,
  });

  const data = perf.data;
  const currency = data?.currency ?? portfolio.baseCurrency;
  const m = data?.metrics;

  const growthOption = useMemo<EChartsOption>(() => {
    const series = data?.series ?? [];
    return {
      animationDuration: 450,
      color: CHART_COLORS,
      grid: { left: 10, right: 20, top: 20, bottom: 58, containLabel: true },
      tooltip: {
        trigger: "axis",
        backgroundColor: "rgba(11,34,38,0.94)",
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        padding: [10, 12],
        formatter: (raw: unknown) => {
          const params = raw as Array<{ axisValue: string; value: [string, number]; marker: string }>;
          if (!params?.length) return "";
          const p = params[0];
          const value = Array.isArray(p.value) ? p.value[1] : Number(p.value);
          return `<div style="font-weight:700;margin-bottom:4px">${fmtDate(p.axisValue)}</div><div>${p.marker} Value <b style="float:right;margin-left:16px">${fmtMoney(value, currency)}</b></div>`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: series.map((p) => p.date),
        axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
        axisTick: { show: false },
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: (v: string) => axisDate(v) },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: (v: number) => axisMoney(v, currency) },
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
          backgroundColor: "rgba(18,41,46,0.04)",
          fillerColor: "rgba(14,124,102,0.15)",
          handleStyle: { color: "#0E7C66", borderColor: "#0E7C66" },
          moveHandleStyle: { color: "rgba(14,124,102,0.35)" },
          dataBackground: {
            lineStyle: { color: "rgba(14,124,102,0.4)", width: 1 },
            areaStyle: { color: "rgba(14,124,102,0.1)" },
          },
          selectedDataBackground: {
            lineStyle: { color: "#0E7C66", width: 1.5 },
            areaStyle: { color: "rgba(14,124,102,0.18)" },
          },
          textStyle: { color: "#6B7C81", fontSize: 10 },
        },
      ],
      series: [
        {
          name: portfolio.name,
          type: "line",
          data: series.map((p) => [p.date, p.value]),
          showSymbol: false,
          symbol: "circle",
          symbolSize: 8,
          sampling: "lttb",
          smooth: false,
          lineStyle: { width: 2.4, color: POSITIVE },
          itemStyle: { color: POSITIVE },
          emphasis: { focus: "series" },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(14,124,102,0.24)" },
                { offset: 1, color: "rgba(14,124,102,0.01)" },
              ],
            },
          },
        },
      ],
    };
  }, [data, currency, portfolio.name]);

  const annualOption = useMemo<EChartsOption>(() => {
    const rows = data?.annualReturns ?? [];
    return {
      animationDuration: 450,
      grid: { left: 8, right: 12, top: 18, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(11,34,38,0.94)",
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (raw: unknown) => {
          const params = raw as Array<{ axisValue: string; value: number }>;
          const p = params[0];
          return `<b>${p.axisValue}</b><br/><span style="margin-right:14px">Calendar return</span><b>${fmtPct(p.value / 100, 2, true)}</b>`;
        },
      },
      xAxis: {
        type: "category",
        data: rows.map((r) => String(r.year)),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
        axisLabel: { color: "#6B7C81", fontSize: 11 },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 30,
          data: rows.map((r) => ({
            value: Number((r.return * 100).toFixed(2)),
            itemStyle: { color: r.return >= 0 ? POSITIVE : NEGATIVE, borderRadius: r.return >= 0 ? [2, 2, 0, 0] : [0, 0, 2, 2] },
          })),
        },
      ],
    };
  }, [data]);

  const drawdownOption = useMemo<EChartsOption>(() => {
    const points = data?.series ?? [];
    return {
      animationDuration: 450,
      grid: { left: 8, right: 14, top: 18, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        backgroundColor: "rgba(11,34,38,0.94)",
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (raw: unknown) => {
          const params = raw as Array<{ axisValue: string; value: [string, number] }>;
          const p = params[0];
          const value = Array.isArray(p.value) ? p.value[1] : Number(p.value);
          return `<b>${fmtDate(p.axisValue)}</b><br/><span style="margin-right:14px">Drawdown</span><b>${value.toFixed(2)}%</b>`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: points.map((p) => p.date),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: (v: string) => axisDate(v) },
      },
      yAxis: {
        type: "value",
        max: 0,
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      },
      series: [
        {
          type: "line",
          data: points.map((p) => [p.date, Number((p.drawdown * 100).toFixed(2))]),
          showSymbol: false,
          sampling: "lttb",
          lineStyle: { width: 1.8, color: NEGATIVE },
          areaStyle: { color: "rgba(192,80,77,0.14)" },
        },
      ],
    };
  }, [data]);

  return (
    <Stack spacing={2.5}>
      <FilterBar
        range={range}
        setRange={setRange}
        mode={mode}
        setMode={setMode}
        schedule={schedule}
        setSchedule={setSchedule}
        customFrom={customFrom}
        setCustomFrom={setCustomFrom}
        customTo={customTo}
        setCustomTo={setCustomTo}
        startingValue={startingValue}
        currency={portfolio.baseCurrency}
      />

      {usingFallbackStart ? (
        <Alert severity="info" sx={{ borderRadius: 1.25 }}>
          The portfolio's initial capital is {fmtMoney(0, portfolio.baseCurrency)}. The chart below uses {fmtMoney(10000, portfolio.baseCurrency)} as an
          illustrative starting value — change the initial capital in Portfolio settings.
        </Alert>
      ) : null}

      {!customReady ? (
        <Alert severity="info" sx={{ borderRadius: 1.25 }}>
          Choose a start and end date (start before end) to view a custom range.
        </Alert>
      ) : null}

      {perf.isError ? <ErrorPanel title="Could not calculate performance" error={perf.error} onRetry={() => perf.refetch()} /> : null}

      {m ? (
        <>
          <CommonTimeframeNote
            label="Common timeframe used"
            startDate={m.startDate}
            endDate={m.endDate}
            years={m.years}
            tone={data && data.warnings.length > 0 ? "warning" : "default"}
          >
            The period where every current holding has price and FX data. Returns, drawdown and the charts use only this window.
            {data && data.warnings.length > 0
              ? " Your selected range reaches before the shared history, so it is limited to these dates."
              : ""}
          </CommonTimeframeNote>

          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", md: "repeat(3, minmax(0,1fr))", xl: "repeat(6, minmax(0,1fr))" } }}>
            <StatCard
              label={`End value from ${fmtCompactMoney(startingValue, currency)}`}
              value={fmtMoney(m.endValue, currency)}
              hint={`${fmtDate(m.startDate)} → ${fmtDate(m.endDate)}`}
              tip="Value at the end of the selected window after investing the initial capital at the start. Changing initial capital scales this amount, not the return percentages."
            />
            <StatCard
              label="CAGR"
              value={fmtPct(m.cagr, 2, true)}
              hint={`${m.years.toFixed(1)} years annualised`}
              tone={m.cagr >= 0 ? "positive" : "negative"}
              tip="Compound annual growth rate: the steady yearly rate that would grow the starting value into the ending value. It smooths out interim rises and falls."
            />
            <StatCard
              label="Avg calendar year"
              value={fmtPct(m.avgAnnualReturn, 2, true)}
              hint={`${data?.annualReturns.length ?? 0} calendar years`}
              tip="Arithmetic average of the displayed calendar-year returns. It can differ from CAGR because it ignores compounding and includes partial first/last years."
            />
            <StatCard
              label="Volatility (ann.)"
              value={fmtPct(m.volatility, 2)}
              hint="Std. dev. of daily returns × √252"
              tip="Annualised standard deviation of daily returns. Higher volatility means larger price swings in both directions, not automatically larger losses."
            />
            <StatCard
              label="Max drawdown"
              value={fmtPct(m.maxDrawdown, 2)}
              hint="Worst peak-to-trough decline"
              tone="negative"
              tip="Largest fall from a prior peak to a later trough within the selected period. A 20% drawdown needs a 25% gain to get back to even."
            />
            <StatCard
              label="Best / worst year"
              value={m.bestYear ? `${fmtPct(m.bestYearReturn, 1, true)} / ${fmtPct(m.worstYearReturn, 1, true)}` : "—"}
              hint={m.bestYear ? `${m.bestYear} / ${m.worstYear}` : "At least one full year needed"}
              tone="accent"
              tip="Best and worst calendar-year returns in the window. The first and last years can be partial depending on the selected timeframe."
            />
          </Box>

          <WarningsAlert warnings={data?.warnings} severity="info" />

          <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "flex-start", sm: "baseline" }} justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Box>
                <Typography variant="h6" component="h2">
                  Growth of {fmtMoney(startingValue, currency)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {factLabel(portfolio)} · {mode === "buy_and_hold" ? "Buy & hold" : `Rebalanced ${schedule}`} · total return
                </Typography>
              </Box>
              {m ? (
                <Typography className="tabular" sx={{ fontWeight: 800, fontSize: "1.15rem", color: m.totalReturn >= 0 ? POSITIVE : NEGATIVE }}>
                  {fmtPct(m.totalReturn, 2, true)} total
                </Typography>
              ) : null}
            </Stack>
            {perf.isLoading && !data ? (
              <Skeleton variant="rounded" height={360} sx={{ borderRadius: 1.25, mt: 1.5 }} />
            ) : (
              <EChart option={growthOption} height={370} aria-label="Portfolio growth chart with range selector" />
            )}
          </Paper>

          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" } }}>
            <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
              <Typography variant="h6" component="h2">
                Calendar-year returns
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Partial first and last years use the available slice of the year.
              </Typography>
              <EChart option={annualOption} height={250} aria-label="Calendar-year returns bar chart" />
            </Paper>
            <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
              <Typography variant="h6" component="h2">
                Drawdown
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Distance from the previous peak; a risk check alongside growth.
              </Typography>
              <EChart option={drawdownOption} height={250} aria-label="Portfolio drawdown chart" />
            </Paper>
          </Box>

          <Typography variant="caption" color="text.secondary" sx={{ display: "block", px: 0.5 }}>
            Prices are daily adjusted closes converted to {currency}; the {mode === "buy_and_hold" ? "portfolio holds initial weights" : "portfolio resets to saved weights at each review"}.
            {data?.warnings.length === 0 ? " No history gaps affected this window." : ""}
          </Typography>
        </>
      ) : null}

      {perf.isLoading && !data && customReady ? (
        <Stack spacing={2}>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", md: "repeat(3, minmax(0,1fr))" } }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: 1.25 }} />
            ))}
          </Box>
          <Skeleton variant="rounded" height={420} sx={{ borderRadius: 1.5 }} />
        </Stack>
      ) : null}

      {perf.isFetching && data ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "right" }}>
          Updating…
        </Typography>
      ) : null}
    </Stack>
  );
}

function factLabel(portfolio: Portfolio): string {
  const top = portfolio.holdings[0];
  if (!top) return "Portfolio";
  return `${portfolio.holdings.length} holdings · largest ${top.instrument.symbol} ${fmtWeightPct(top.weight, 0)}`;
}
