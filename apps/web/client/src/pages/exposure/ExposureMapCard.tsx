import { useMemo, useState } from "react";
import { Box, Chip, Paper, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import type { EChartsOption } from "echarts";
import type { ExposureResponse, ExposureRow } from "../../types";
import { fmtPct, fmtWeightPct } from "../../format";
import { CHART_COLORS } from "../../theme";
import EChart from "../../components/EChart";
import { CoverageChip, fmtDeltaPp } from "./ExposureRows";

const MAP_DIMENSIONS: Array<{ value: MapDim; label: string }> = [
  { value: "region", label: "Regions" },
  { value: "country", label: "Countries" },
  { value: "sector", label: "Sectors" },
  { value: "company", label: "Companies" },
];

type MapDim = "region" | "country" | "sector" | "company";

export default function ExposureMapCard({
  current,
  target,
}: {
  current: ExposureResponse["dimensions"];
  target?: ExposureResponse["dimensions"];
}) {
  const [dim, setDim] = useState<MapDim>("country");
  const [view, setView] = useState<"treemap" | "compare">("treemap");
  const currentDim = current[dim];
  const targetDim = target?.[dim];
  const effectiveView = view === "compare" && targetDim ? "compare" : "treemap";

  const treemapOption = useMemo<EChartsOption>(() => {
    const rows = (currentDim?.rows ?? []).slice(0, 24);
    const targetMap = new Map((targetDim?.rows ?? []).map((r) => [r.label, r.weight]));
    return {
      animationDuration: 350,
      tooltip: {
        trigger: "item",
        backgroundColor: "rgba(11,34,38,0.94)",
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (raw: unknown) => {
          const p = raw as { data?: { row?: ExposureRow } };
          const row = p.data?.row;
          if (!row) return "";
          let html = `<div style="font-weight:700;margin-bottom:3px">${row.label}</div><div>Current <b>${fmtWeightPct(row.weight, 2)}</b></div>`;
          const targetWeight = targetMap.get(row.label);
          if (targetWeight != null) {
            html += `<div>Target <b>${fmtWeightPct(targetWeight, 2)}</b> (${fmtDeltaPp(targetWeight - row.weight)})</div>`;
          }
          if (row.contributors?.length) {
            html += `<div style="margin-top:4px;opacity:.8">${row.contributors
              .slice(0, 4)
              .map((c) => `${c.symbol} ${fmtWeightPct(c.weight, 1)}`)
              .join(" · ")}</div>`;
          }
          return html;
        },
      },
      series: [
        {
          type: "treemap",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          label: {
            show: true,
            color: "#fff",
            fontSize: 11,
            fontWeight: 650,
            lineHeight: 15,
            overflow: "truncate",
            formatter: (raw: unknown) => {
              const p = raw as { name?: string; value?: number };
              return `${p.name ?? ""}\n${Number(p.value ?? 0).toFixed(1)}%`;
            },
          },
          upperLabel: { show: false },
          itemStyle: { borderColor: "#fff", borderWidth: 2, gapWidth: 2, borderRadius: 2 },
          emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,0.18)" } },
          data: rows.map((row, i) => ({
            name: row.label,
            value: Number((row.weight * 100).toFixed(2)),
            row,
            itemStyle: { color: CHART_COLORS[i % CHART_COLORS.length] },
          })),
        },
      ],
    };
  }, [currentDim, targetDim]);

  const compareRows = useMemo(() => {
    const currentMap = new Map((currentDim?.rows ?? []).map((r) => [r.label, r.weight]));
    const targetMap = new Map((targetDim?.rows ?? []).map((r) => [r.label, r.weight]));
    const labels = new Set([...currentMap.keys(), ...targetMap.keys()]);
    return Array.from(labels)
      .map((label) => ({
        label,
        current: currentMap.get(label) ?? 0,
        target: targetMap.get(label) ?? 0,
      }))
      .sort((a, b) => Math.max(b.current, b.target) - Math.max(a.current, a.target))
      .slice(0, 10)
      .reverse();
  }, [currentDim, targetDim]);

  const compareOption = useMemo<EChartsOption>(
    () => ({
      animationDuration: 350,
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 12,
        itemHeight: 8,
        textStyle: { color: "#5B6D72", fontSize: 11 },
        data: ["Current", "Target"],
      },
      grid: { left: 8, right: 22, top: 32, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(11,34,38,0.94)",
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (raw: unknown) => {
          const params = raw as Array<{ axisValue?: string; seriesName?: string; value?: number; marker?: string }>;
          if (!params?.length) return "";
          const cur = params.find((p) => p.seriesName === "Current")?.value ?? 0;
          const tgt = params.find((p) => p.seriesName === "Target")?.value ?? 0;
          const rowsHtml = params
            .map((p) => `<div>${p.marker ?? ""} ${p.seriesName} <b style="float:right;margin-left:18px">${Number(p.value ?? 0).toFixed(2)}%</b></div>`)
            .join("");
          return `<div style="font-weight:700;margin-bottom:3px">${params[0].axisValue ?? ""}</div>${rowsHtml}<div style="opacity:.8;margin-top:3px">Target − current: ${fmtDeltaPp((tgt - cur) / 100)}</div>`;
        },
      },
      xAxis: {
        type: "value",
        axisLabel: { color: "#6B7C81", fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "rgba(18,41,46,0.06)" } },
      },
      yAxis: {
        type: "category",
        data: compareRows.map((r) => r.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "rgba(18,41,46,0.16)" } },
        axisLabel: { color: "#4F6166", fontSize: 11, width: 150, overflow: "truncate" },
      },
      series: [
        {
          name: "Current",
          type: "bar",
          barMaxWidth: 13,
          itemStyle: { color: "#0E7C66", borderRadius: [0, 2, 2, 0] },
          data: compareRows.map((r) => Number((r.current * 100).toFixed(2))),
        },
        {
          name: "Target",
          type: "bar",
          barMaxWidth: 13,
          itemStyle: { color: "#E8A33D", borderRadius: [0, 2, 2, 0] },
          data: compareRows.map((r) => Number((r.target * 100).toFixed(2))),
        },
      ],
    }),
    [compareRows],
  );

  const noTreemapData = (currentDim?.rows.length ?? 0) === 0;
  const dimLabel = MAP_DIMENSIONS.find((d) => d.value === dim)?.label ?? dim;

  return (
    <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
      <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", lg: "flex-start" }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h6" component="h3">
              Exposure map
            </Typography>
            <CoverageChip dim={currentDim} label={dimLabel} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 720 }}>
            {effectiveView === "treemap"
              ? `Treemap of the current look-through ${dimLabel.toLowerCase()} weights. The coverage badge shows how much of invested assets is classified.`
              : `Current portfolio weights compared with the target mix for ${dimLabel.toLowerCase()}. Target weights come from the saved rebalancing policy.`}
          </Typography>
        </Box>
        <Stack spacing={1} alignItems={{ xs: "flex-start", lg: "flex-end" }} sx={{ flexShrink: 0 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={dim}
            onChange={(_, value: MapDim | null) => value && setDim(value)}
            aria-label="Exposure map dimension"
            sx={{ "& .MuiToggleButton-root": { px: 1.25, py: 0.45, fontWeight: 650, borderColor: "divider" } }}
          >
            {MAP_DIMENSIONS.map((d) => (
              <ToggleButton key={d.value} value={d.value}>
                {d.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={effectiveView}
            onChange={(_, value: "treemap" | "compare" | null) => value && setView(value)}
            aria-label="Exposure map view"
            sx={{ "& .MuiToggleButton-root": { px: 1.25, py: 0.45, fontWeight: 650, borderColor: "divider" } }}
          >
            <ToggleButton value="treemap">Treemap</ToggleButton>
            <Tooltip title={targetDim ? "Compare current weights with the target mix" : "Target mix is unavailable until the rebalancing policy targets total 100%."}>
              <span>
                <ToggleButton value="compare" disabled={!targetDim}>
                  Target vs current
                </ToggleButton>
              </span>
            </Tooltip>
          </ToggleButtonGroup>
        </Stack>
      </Stack>

      <Box sx={{ mt: 1.75 }}>
        {effectiveView === "treemap" ? (
          noTreemapData ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 6, textAlign: "center" }}>
              No classified {dimLabel.toLowerCase()} exposure yet.
            </Typography>
          ) : (
            <EChart option={treemapOption} height={340} aria-label={`Treemap of ${dimLabel} exposure`} />
          )
        ) : compareRows.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 6, textAlign: "center" }}>
            No classified {dimLabel.toLowerCase()} exposure to compare.
          </Typography>
        ) : (
          <EChart option={compareOption} height={340} aria-label={`Current versus target ${dimLabel} exposure`} />
        )}
      </Box>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
        <Typography variant="caption" color="text.secondary">
          {effectiveView === "treemap"
            ? `Showing up to 24 largest ${dimLabel.toLowerCase()} groups by current weight. Hover a block for details and contributors.`
            : `Showing the ${compareRows.length} largest ${dimLabel.toLowerCase()} groups by current or target weight.`}
        </Typography>
        {currentDim && currentDim.unknownWeight > 0.0005 ? (
          <Chip label={`Not classified: ${fmtWeightPct(currentDim.unknownWeight, 1)}`} size="small" variant="outlined" />
        ) : null}
      </Stack>
    </Paper>
  );
}
