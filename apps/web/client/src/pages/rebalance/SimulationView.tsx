import { useMemo } from "react";
import { Alert, Box, Chip, Stack, Typography } from "@mui/material";
import type { EChartsOption } from "echarts";
import { alpha } from "@mui/material/styles";
import type { SimulationResponse } from "../../types";
import { fmtDate, fmtMoney, fmtPct } from "../../format";
import EChart from "../../components/EChart";
import StatCard from "../../components/StatCard";
import { chartTooltipStyle, useChartTokens } from "../../theme";
import { WarningsAlert } from "../../components/Feedback";

export default function SimulationView({ sim }: { sim: SimulationResponse }) {
  const chart = useChartTokens();
  const s = sim.summary;
  const driftOption = useMemo<EChartsOption>(() => {
    const points = sim.series ?? [];
    const events = sim.events ?? [];
    const bandPct = sim.bandType === "absolute" ? Number((sim.bandValue * 100).toFixed(3)) : null;
    const axisDate = (raw: string | number) => {
      const ts = typeof raw === "number" ? raw : Date.parse(String(raw));
      return Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : String(raw);
    };
    return {
      animationDuration: 400,
      grid: { left: 8, right: 18, top: 36, bottom: 54, containLabel: true },
      legend: {
        top: 0,
        left: 0,
        icon: "roundRect",
        itemWidth: 13,
        itemHeight: 4,
        textStyle: { color: chart.legendText, fontSize: 11 },
        data: ["Max drift (pp)", "Rebalance"],
      },
      tooltip: {
        trigger: "axis",
        ...chartTooltipStyle(chart),
        formatter: (raw: unknown) => {
          const params = raw as Array<{
            seriesName?: string;
            marker?: string;
            value?: [string | number, number];
            data?: { event?: { maxDriftBefore: number; breachedRows: string[] } };
          }>;
          if (!params?.length) return "";
          const first = params[0];
          const dateStr = first.value ? axisDate(first.value[0]) : "";
          let html = `<div style="font-weight:700;margin-bottom:4px">${fmtDate(dateStr)}</div>`;
          for (const p of params) {
            if (p.data?.event) {
              const ev = p.data.event;
              html += `<div>${p.marker ?? ""} Rebalance triggered · pre-trade drift <b>${fmtPct(ev.maxDriftBefore, 2)}</b></div>`;
              if (ev.breachedRows.length) html += `<div style="opacity:.75;margin-left:14px">Breached: ${ev.breachedRows.join(", ")}</div>`;
            } else if (p.value) {
              html += `<div>${p.marker ?? ""} Max drift <b>${Number(p.value[1]).toFixed(2)} pp</b></div>`;
            }
          }
          return html;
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
        min: 0,
        axisLabel: { color: chart.axisLabel, fontSize: 11, formatter: (v: number) => `${Number(v).toFixed(1)} pp` },
        splitLine: { lineStyle: { color: chart.splitLine } },
      },
      dataZoom: [
        { type: "inside", start: 0, end: 100 },
        {
          type: "slider",
          height: 18,
          bottom: 8,
          start: 0,
          end: 100,
          borderColor: "transparent",
          backgroundColor: chart.dataZoomBg,
          fillerColor: chart.dataZoomFiller,
          handleStyle: { color: chart.dataZoomHandle, borderColor: chart.dataZoomHandle },
          moveHandleStyle: { color: chart.dataZoomMoveHandle },
          dataBackground: {
            lineStyle: { color: chart.dataZoomLine, width: 1 },
            areaStyle: { color: chart.dataZoomArea },
          },
          textStyle: { color: chart.axisLabel, fontSize: 10 },
        },
      ],
      series: [
        {
          name: "Max drift (pp)",
          type: "line",
          data: points.map((p) => [p.date, Number((p.maxDrift * 100).toFixed(3))]),
          showSymbol: false,
          sampling: "lttb",
          lineStyle: { width: 2, color: chart.positive },
          itemStyle: { color: chart.positive },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: alpha(chart.positive, 0.16) },
                { offset: 1, color: alpha(chart.positive, 0.01) },
              ],
            },
          },
          markLine:
            bandPct != null
              ? {
                  silent: true,
                  symbol: "none",
                  lineStyle: { color: chart.negative, type: "dashed", width: 1.2 },
                  label: {
                    formatter: `Band ${bandPct}%`,
                    position: "insideEndTop",
                    color: chart.negative,
                    fontSize: 10,
                  },
                  data: [{ yAxis: bandPct }],
                }
              : undefined,
        },
        {
          name: "Rebalance",
          type: "scatter",
          data: events.map((e) => ({
            value: [e.date, Number((e.maxDriftBefore * 100).toFixed(3))],
            event: e,
          })),
          symbolSize: 11,
          z: 5,
          itemStyle: { color: chart.accent, borderColor: chart.pieBorder, borderWidth: 1.5 },
          emphasis: { scale: 1.35 },
        },
      ],
    };
  }, [sim, chart]);

  return (
    <Stack spacing={2}>
      <WarningsAlert warnings={sim.warnings} severity="info" />
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", md: "repeat(3, minmax(0,1fr))", xl: "repeat(6, minmax(0,1fr))" } }}>
        <StatCard label="Rebalances" value={s.rebalanceCount} hint={`${fmtDate(sim.from)} → ${fmtDate(sim.to)}`} tone="accent" />
        <StatCard label="End value" value={fmtMoney(s.endValue, sim.currency)} hint={`From ${fmtMoney(s.startValue, sim.currency)}`} />
        <StatCard label="Total turnover" value={fmtPct(s.totalTurnover, 1)} hint="Sum of one-way turnover per event" />
        <StatCard label="Estimated cost" value={fmtMoney(s.estimatedCost, sim.currency)} hint="Cost bps × traded value" />
        <StatCard
          label="Avg. time between"
          value={s.averageDaysBetween != null ? `${Math.round(s.averageDaysBetween)} days` : "—"}
          hint={s.rebalanceCount >= 2 ? "Between triggered reviews" : "Needs two events"}
        />
        <StatCard label="Final max drift" value={fmtPct(s.finalMaxDrift, 2)} hint="Largest gap to target at the end" tone={s.finalMaxDrift > 0.05 ? "accent" : "positive"} />
      </Box>

      <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, p: { xs: 1.5, md: 2 } }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={0.5} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "baseline" }}>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>
              Drift and rebalance points
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Maximum drift from target over time (percentage points). Orange markers show scheduled reviews that breached a band and traded back to target.
              {sim.bandType === "absolute" ? " The dashed line is your absolute band." : " Relative bands are assessed per holding against its own target."}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
            {sim.events.length} trigger{sim.events.length === 1 ? "" : "s"}
          </Typography>
        </Stack>
        {(sim.series?.length ?? 0) > 0 ? (
          <EChart option={driftOption} height={290} aria-label="Rebalancing drift over time with rebalance points marked" />
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
            No drift series available for this window.
          </Typography>
        )}
      </Box>

      {sim.events.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 1.25 }}>
          With this saved policy no scheduled review breached a band between {fmtDate(sim.from)} and {fmtDate(sim.to)}. The portfolio would have been left
          untouched.
        </Alert>
      ) : (
        <Stack spacing={1.5}>
          {sim.events.map((event) => (
            <Box key={event.date} sx={{ p: 2, borderRadius: 1.25, border: "1px solid", borderColor: "divider" }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
                <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography sx={{ fontWeight: 750 }}>{fmtDate(event.date)}</Typography>
                  <Chip label={`Max drift before ${fmtPct(event.maxDriftBefore, 2)}`} size="small" color="warning" variant="outlined" />
                  {event.breachedRows.map((s) => (
                    <Chip key={s} label={s} size="small" variant="outlined" />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Value {fmtMoney(event.value, sim.currency)} · turnover {fmtPct(event.turnover, 2)} · est. cost {fmtMoney(event.estimatedCost, sim.currency)}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
                {event.trades.map((t) => (
                  <Chip
                    key={`${t.instrumentId}-${t.action}`}
                    label={`${t.action} ${fmtMoney(Math.abs(t.amount), sim.currency)} · ${t.symbol}`}
                    size="small"
                    color={t.action === "Buy" ? "success" : "error"}
                    variant="outlined"
                    sx={{ fontWeight: 650 }}
                  />
                ))}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
      <Typography variant="caption" color="text.secondary">
        Simulation uses saved weights, target mix and band settings with fractional units and no taxes; the cost estimate is reported separately and not
        deducted from end value. Contributions are not included in this rebalancing history.
      </Typography>
    </Stack>
  );
}
