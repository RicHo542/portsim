import type { EChartsOption } from "echarts";
import type { HoldingOverviewResponse } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtNumber, fmtPct } from "../../format";
import { NEGATIVE, POSITIVE } from "../../theme";

export function growthOption(data: HoldingOverviewResponse, currency: string): EChartsOption {
  const points = data.growth;
  const windowStart = data.applied.windowStart;
  const windowEnd = data.applied.windowEnd;
  const hasWindow = Boolean(windowStart && windowEnd && data.applied.source === "historical");
  return {
    animationDuration: 300,
    grid: { left: 8, right: 18, top: 20, bottom: 38, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(11,34,38,0.94)",
      borderWidth: 0,
      textStyle: { color: "#fff", fontSize: 12 },
      formatter: (raw: unknown) => {
        const params = raw as Array<{ dataIndex: number }>;
        if (!params?.length) return "";
        const p = points[params[0].dataIndex];
        if (!p) return "";
        const windowNote = hasWindow && p.date >= (windowStart ?? "") && p.date <= (windowEnd ?? "") ? '<div style="opacity:.75;margin-top:2px">Inside applied window</div>' : "";
        return `<div style="font-weight:700;margin-bottom:2px">${fmtDate(p.date)}</div><div>Growth of ${fmtMoney(10000, currency)} <b>${fmtMoney(p.value, currency)}</b></div>${windowNote}`;
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: points.map((p) => p.date),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
      axisLabel: {
        color: "#6B7C81",
        fontSize: 11,
        formatter: (value: string) => {
          const d = new Date(`${value}T00:00:00Z`);
          return Number.isNaN(d.getTime()) ? value : String(d.getUTCFullYear());
        },
        interval: Math.max(0, Math.floor(points.length / 7) - 1),
      },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      axisLabel: { color: "#6B7C81", fontSize: 11, formatter: (v: number) => fmtCompactMoney(v, currency) },
    },
    series: [
      {
        name: "Growth of 10,000",
        type: "line",
        data: points.map((p) => p.value),
        showSymbol: false,
        lineStyle: { width: 2.2, color: POSITIVE },
        itemStyle: { color: POSITIVE },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: "rgba(14,124,102,0.18)" },
              { offset: 1, color: "rgba(14,124,102,0.01)" },
            ],
          },
        },
        markArea: hasWindow
          ? {
              silent: true,
              itemStyle: { color: "rgba(232,163,61,0.15)" },
              label: {
                show: true,
                position: "insideTop",
                color: "#8A5E15",
                fontSize: 10,
                fontWeight: 700,
                formatter: "Applied window",
              },
              data: [[{ xAxis: windowStart as string }, { xAxis: windowEnd as string }]],
            }
          : undefined,
      },
    ],
  };
}

export function yearlyOption(data: HoldingOverviewResponse): EChartsOption {
  const rows = data.yearly.returns;
  return {
    animationDuration: 250,
    grid: { left: 4, right: 8, top: 16, bottom: 28, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "rgba(11,34,38,0.94)",
      borderWidth: 0,
      textStyle: { color: "#fff", fontSize: 12 },
      formatter: (raw: unknown) => {
        const params = raw as Array<{ dataIndex: number }>;
        const row = rows[params?.[0]?.dataIndex ?? -1];
        if (!row) return "";
        return `<div style="font-weight:700">${row.year}</div><div>Calendar-year return <b>${fmtPct(row.return, 2, true)}</b></div>`;
      },
    },
    xAxis: {
      type: "category",
      data: rows.map((r) => String(r.year)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
      axisLabel: { color: "#6B7C81", fontSize: 10 },
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      axisLabel: {
        color: "#6B7C81",
        fontSize: 10,
        formatter: (v: number) => `${Math.round(v * 100)}%`,
      },
    },
    series: [
      {
        name: "Calendar-year return",
        type: "bar",
        barMaxWidth: 28,
        data: rows.map((r) => ({
          value: r.return,
          itemStyle: { color: r.return >= 0 ? POSITIVE : NEGATIVE, borderRadius: r.return >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] },
        })),
      },
    ],
  };
}

export function monthlyHistogramOption(data: HoldingOverviewResponse): EChartsOption {
  const bins = data.monthly.histogram;
  const total = Math.max(1, data.monthly.totalMonths);
  const centers = bins.map((b) => (b.from + b.to) / 2);
  const interval = Math.max(0, Math.ceil(bins.length / 6) - 1);
  return {
    animationDuration: 250,
    grid: { left: 4, right: 8, top: 16, bottom: 28, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "rgba(11,34,38,0.94)",
      borderWidth: 0,
      textStyle: { color: "#fff", fontSize: 12 },
      formatter: (raw: unknown) => {
        const params = raw as Array<{ dataIndex: number }>;
        const bin = bins[params?.[0]?.dataIndex ?? -1];
        if (!bin) return "";
        return `<div style="font-weight:700;margin-bottom:2px">${fmtPct(bin.from, 2, true)} to ${fmtPct(bin.to, 2, true)}</div><div><b>${bin.count}</b> of ${total} months (${fmtPct(bin.count / total, 1)})</div>`;
      },
    },
    xAxis: {
      type: "category",
      data: bins.map((_, i) => String(i)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
      axisLabel: {
        color: "#6B7C81",
        fontSize: 10,
        interval,
        formatter: (value: string) => fmtPct(centers[Number(value)] ?? 0, 1, false),
      },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      axisLabel: {
        color: "#6B7C81",
        fontSize: 10,
        formatter: (v: number) => fmtNumber(v, 0),
      },
    },
    series: [
      {
        name: "Months",
        type: "bar",
        barCategoryGap: "12%",
        data: bins.map((b) => ({
          value: b.count,
          itemStyle: {
            color: (b.from + b.to) / 2 >= 0 ? POSITIVE : NEGATIVE,
            opacity: 0.82,
            borderRadius: [2, 2, 0, 0],
          },
        })),
      },
    ],
  };
}
