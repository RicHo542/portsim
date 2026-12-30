import type {
  CustomSeriesRenderItemAPI,
  CustomSeriesRenderItemParams,
  CustomSeriesRenderItemReturn,
  EChartsOption,
} from "echarts";
import type { ProjectionPoint, SimulationResponse } from "../../types";
import { alpha } from "@mui/material/styles";
import { fmtCompactMoney, fmtMoney, fmtNumber, fmtPct } from "../../format";
import { chartTooltipStyle, type ChartTokens } from "../../theme";

export function fanChartOption(
  sim: SimulationResponse,
  deterministicSeries: ProjectionPoint[],
  currency: string,
  targetAmount: number,
  chart: ChartTokens,
): EChartsOption {
  const points = sim.monthly;
  const labels = points.map((p) => p.label);
  const deterministic = labels.map((_, i) => deterministicSeries[i]?.value ?? null);
  const hasTarget = targetAmount > 0;
  const median = points.map((p) => p.p50);
  const outerLow = points.map((p) => p.p10);
  const outerRange = points.map((p) => p.p90 - p.p10);
  const innerLow = points.map((p) => p.p25);
  const innerRange = points.map((p) => p.p75 - p.p25);

  return {
    animationDuration: 250,
    grid: { left: 8, right: 18, top: 34, bottom: 44, containLabel: true },
    legend: {
      top: 0,
      right: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: chart.legendText, fontSize: 11 },
      data: ["Median", "Deterministic plan", ...(hasTarget ? ["Target"] : [])],
    },
    tooltip: {
      trigger: "axis",
      ...chartTooltipStyle(chart),
      formatter: (raw: unknown) => {
        const params = raw as Array<{ dataIndex: number }>;
        const i = params?.[0]?.dataIndex ?? -1;
        const p = points[i];
        if (!p) return "";
        const row = (label: string, value: number, strong = false) =>
          `<div><span style="display:inline-block;min-width:150px;opacity:.82">${label}</span><b style="${strong ? "" : "font-weight:500;float:right;margin-left:18px"}">${fmtMoney(value, currency)}</b></div>`;
        const rows = [
          row("90th percentile", p.p90),
          row("75th percentile", p.p75),
          row("Median (50th)", p.p50, true),
          row("25th percentile", p.p25),
          row("10th percentile", p.p10),
        ];
        const det = deterministicSeries[i]?.value;
        if (det != null) rows.push(row("Deterministic plan", det));
        if (hasTarget) rows.push(row("Target", targetAmount));
        return `<div style="font-weight:700;margin-bottom:4px">${p.label}</div>${rows.join("")}`;
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: labels,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: chart.axisLine } },
      axisLabel: {
        color: chart.axisLabel,
        fontSize: 11,
        interval: Math.max(0, Math.floor(labels.length / 8) - 1),
      },
    },
    yAxis: {
      type: "value",
      scale: false,
      splitLine: { lineStyle: { color: chart.splitLine } },
      axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => fmtCompactMoney(v, currency) },
    },
    series: [
      {
        name: "outer-base",
        type: "line",
        stack: "outer",
        data: outerLow,
        showSymbol: false,
        symbol: "none",
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { opacity: 0 },
        silent: true,
        tooltip: { show: false },
      },
      {
        name: "10th–90th percentile",
        type: "line",
        stack: "outer",
        data: outerRange,
        showSymbol: false,
        symbol: "none",
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { color: alpha(chart.positive, 0.14) },
        silent: true,
        tooltip: { show: false },
      },
      {
        name: "inner-base",
        type: "line",
        stack: "inner",
        data: innerLow,
        showSymbol: false,
        symbol: "none",
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { opacity: 0 },
        silent: true,
        tooltip: { show: false },
      },
      {
        name: "25th–75th percentile",
        type: "line",
        stack: "inner",
        data: innerRange,
        showSymbol: false,
        symbol: "none",
        lineStyle: { opacity: 0, width: 0 },
        areaStyle: { color: alpha(chart.positive, 0.24) },
        silent: true,
        tooltip: { show: false },
      },
      {
        name: "Median",
        type: "line",
        data: median,
        showSymbol: false,
        symbol: "none",
        lineStyle: { width: 2.3, color: chart.positive },
        itemStyle: { color: chart.positive },
        z: 4,
      },
      {
        name: "Deterministic plan",
        type: "line",
        data: deterministic,
        showSymbol: false,
        symbol: "none",
        lineStyle: { width: 1.6, type: "dashed", color: chart.deterministic },
        itemStyle: { color: chart.deterministic },
        z: 3,
      },
      ...(hasTarget
        ? [
            {
              name: "Target",
              type: "line" as const,
              data: labels.map(() => targetAmount),
              showSymbol: false,
              symbol: "none",
              lineStyle: { width: 1.5, type: "dashed" as const, color: chart.accent },
              itemStyle: { color: chart.accent },
              z: 2,
            },
          ]
        : []),
    ],
  };
}

export function histogramOption(
  sim: SimulationResponse,
  currency: string,
  targetAmount: number,
  chart: ChartTokens,
): EChartsOption {
  const bins = sim.histogram;
  const first = bins[0];
  const last = bins[bins.length - 1];
  const minValue = first?.from ?? 0;
  const maxValue = last?.to ?? minValue + 1;
  const hasTarget = targetAmount > 0;
  let xMin = hasTarget ? Math.min(minValue, targetAmount) : minValue;
  let xMax = hasTarget ? Math.max(maxValue, targetAmount) : maxValue;
  if (xMax <= xMin) xMax = xMin + 1;
  const pad = (xMax - xMin) * 0.03;
  xMin -= pad;
  xMax += pad;

  const renderItem = (_params: CustomSeriesRenderItemParams, api: CustomSeriesRenderItemAPI): CustomSeriesRenderItemReturn => {
    const from = Number(api.value(0));
    const to = Number(api.value(1));
    const count = Number(api.value(2));
    const topLeft = api.coord([from, count]);
    const topRight = api.coord([to, count]);
    const baseline = api.coord([from, 0]);
    const width = Math.max(1, topRight[0] - topLeft[0] - 1);
    const height = Math.max(0, baseline[1] - topLeft[1]);
    return {
      type: "rect",
      shape: { x: topLeft[0] + 0.5, y: baseline[1] - height, width, height },
      style: api.style(),
    };
  };

  const series: NonNullable<EChartsOption["series"]> = [
    {
      name: "Ending value",
      type: "custom",
      data: bins.map((b) => [b.from, b.to, b.count]),
      encode: { x: [0, 1], y: 2, tooltip: [0, 1, 2] },
      itemStyle: { color: chart.histogramFill, borderColor: chart.histogramBorder, borderWidth: 0.5 },
      renderItem,
    },
  ];
  if (hasTarget) {
    series.push({
      name: "Target",
      type: "line",
      data: [],
      silent: true,
      markLine: {
        silent: true,
        symbol: "none",
        animation: false,
        lineStyle: { color: chart.accent, type: "dashed", width: 1.8 },
        label: {
          formatter: `Target ${fmtCompactMoney(targetAmount, currency)}`,
          position: "insideEndTop",
          color: chart.windowLabel,
          fontSize: 10,
          fontWeight: 700,
        },
        data: [{ xAxis: targetAmount }],
      },
    });
  }

  return {
    animationDuration: 250,
    grid: { left: 8, right: 18, top: 22, bottom: 38, containLabel: true },
    tooltip: {
      trigger: "item",
      ...chartTooltipStyle(chart),
      formatter: (raw: unknown) => {
        const value = (raw as { value?: Array<number | string> }).value;
        if (!value) return "";
        const from = Number(value[0]);
        const to = Number(value[1]);
        const count = Number(value[2]);
        const paths = Math.max(1, sim.inputs.paths);
        return `<div style="font-weight:700;margin-bottom:3px">${fmtMoney(from, currency)} – ${fmtMoney(to, currency)}</div><div><b>${fmtNumber(count, 0)}</b> of ${fmtNumber(paths, 0)} paths (${fmtPct(count / paths, 1)})</div>`;
      },
    },
    xAxis: {
      type: "value",
      min: xMin,
      max: xMax,
      splitLine: { show: false },
      axisLine: { lineStyle: { color: chart.axisLine } },
      axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => fmtCompactMoney(v, currency) },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { color: chart.splitLine } },
      axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => fmtNumber(v, 0) },
    },
    series,
  };
}
