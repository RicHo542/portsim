import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  Skeleton,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import { Link as RouterLink } from "react-router-dom";
import type { EChartsOption } from "echarts";
import { previewExposure } from "../../api";
import type { ExposureDimension, ExposureResponse } from "../../types";
import { fmtPct, fmtWeightPct } from "../../format";
import EChart from "../../components/EChart";
import { WarningsAlert } from "../../components/Feedback";
import { useTheme } from "@mui/material/styles";
import { chartTooltipStyle, useChartTokens, type ChartTokens } from "../../theme";
import type { DraftHolding } from "./draft";

interface PieSlice {
  name: string;
  value: number;
  color: string;
}

type PieDim = "region" | "country" | "sector" | "company";

const PIE_DIMENSIONS: Array<{ key: PieDim; title: string; subtitle: string }> =
  [
    { key: "region", title: "Regions", subtitle: "Broad geographic exposure" },
    {
      key: "country",
      title: "Countries",
      subtitle: "Look-through country weights",
    },
    { key: "sector", title: "Sectors", subtitle: "Company sectors" },
    {
      key: "company",
      title: "Top companies",
      subtitle: "Direct stocks and ETF top holdings",
    },
  ];

function buildPieSlices(
  dim: ExposureDimension | undefined,
  cashWeight: number,
  hideUnclassified: boolean,
  chart: ChartTokens,
): PieSlice[] {
  const rows = dim?.rows ?? [];
  const slices: PieSlice[] = rows.slice(0, 5).map((row, i) => ({
    name: row.label,
    value: row.weight,
    color: chart.palette[i % chart.palette.length],
  }));
  const rest = rows.slice(5).reduce((sum, row) => sum + row.weight, 0);
  if (rest > 0.0005)
    slices.push({
      name: "Other classified",
      value: rest,
      color: chart.otherClassified,
    });
  const unknown = dim?.unknownWeight ?? 0;
  if (!hideUnclassified && unknown > 0.0005)
    slices.push({
      name: "Not classified",
      value: unknown,
      color: chart.notClassified,
    });
  if (cashWeight > 0.0005)
    slices.push({ name: "Cash", value: cashWeight, color: chart.cash });
  return slices;
}

function ExposurePieCard({
  title,
  subtitle,
  dim,
  cashWeight,
  hideUnclassified,
}: {
  title: string;
  subtitle: string;
  dim: ExposureDimension | undefined;
  cashWeight: number;
  hideUnclassified: boolean;
}) {
  const muiTheme = useTheme();
  const chart = useChartTokens();
  const slices = useMemo(
    () => buildPieSlices(dim, cashWeight, hideUnclassified, chart),
    [dim, cashWeight, hideUnclassified, chart],
  );
  const emptyLabel =
    hideUnclassified && (dim?.unknownWeight ?? 0) > 0.0005
      ? "Only unclassified exposure"
      : "No exposure data yet";

  const option = useMemo<EChartsOption>(
    () => ({
      animationDuration: 350,
      color: slices.map((s) => s.color),
      title: {
        text: fmtPct(dim?.coverage ?? 0, 0),
        subtext: "classified",
        left: "center",
        top: "34%",
        textStyle: {
          fontSize: 21,
          fontWeight: 800,
          color: muiTheme.palette.text.primary,
          fontFamily: "Inter, sans-serif",
        },
        subtextStyle: {
          fontSize: 10,
          color: chart.axisLabel,
          fontFamily: "Inter, sans-serif",
        },
      },
      tooltip: {
        trigger: "item",
        ...chartTooltipStyle(chart),
        formatter: (raw: unknown) => {
          const p = raw as { name: string; value: number; marker: string };
          return `${p.marker} <b>${p.name}</b><br/>${fmtWeightPct(Number(p.value) / 100, 2)} of entered portfolio`;
        },
      },
      series: [
        {
          type: "pie",
          radius: ["58%", "80%"],
          center: ["50%", "50%"],
          padAngle: 1.5,
          itemStyle: { borderRadius: 2, borderColor: chart.pieBorder, borderWidth: 1.5 },
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data: slices.map((s) => ({
            name: s.name,
            value: Number((s.value * 100).toFixed(2)),
          })),
        },
      ],
    }),
    [slices, dim, chart, muiTheme.palette.text.primary],
  );

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1.25,
        p: 1.75,
        bgcolor: "background.paper",
        minWidth: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Typography
        variant="subtitle2"
        component="h3"
        sx={{ fontWeight: 750, lineHeight: 1.25 }}
      >
        {title}
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mt: 0.15 }}
      >
        {subtitle}
      </Typography>

      {slices.length === 0 ? (
        <Box sx={{ height: 190, display: "grid", placeItems: "center" }}>
          <Typography variant="caption" color="text.disabled">
            {emptyLabel}
          </Typography>
        </Box>
      ) : (
        <EChart
          option={option}
          height={190}
          aria-label={`${title} live exposure donut chart`}
        />
      )}

      <Stack spacing={0.45} sx={{ mt: 0.5 }}>
        {slices.map((slice) => (
          <Stack
            key={slice.name}
            direction="row"
            spacing={0.75}
            alignItems="center"
            justifyContent="space-between"
          >
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              sx={{ minWidth: 0 }}
            >
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  bgcolor: slice.color,
                  flexShrink: 0,
                }}
              />
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                title={slice.name}
                sx={{ fontSize: "0.72rem" }}
              >
                {slice.name}
              </Typography>
            </Stack>
            <Typography
              variant="caption"
              className="tabular"
              sx={{ fontWeight: 700, fontSize: "0.72rem", flexShrink: 0 }}
            >
              {fmtWeightPct(slice.value, 1)}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

interface Props {
  portfolioId: string;
  holdings: DraftHolding[];
  dirty: boolean;
}

export default function LiveExposurePreview({
  portfolioId,
  holdings,
  dirty,
}: Props) {
  const [debounced, setDebounced] = useState(holdings);
  const [hideUnclassified, setHideUnclassified] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(holdings), 300);
    return () => window.clearTimeout(timer);
  }, [holdings]);

  const items = useMemo(
    () =>
      debounced
        .map((h) => ({
          instrumentId: h.instrument.id,
          weight: Number(h.weight) / 100,
        }))
        .filter((h) => Number.isFinite(h.weight) && h.weight > 0),
    [debounced],
  );
  const key = items
    .map((h) => `${h.instrumentId}:${h.weight.toFixed(6)}`)
    .sort()
    .join("|");

  const query = useQuery({
    queryKey: ["exposure-preview", key],
    queryFn: () => previewExposure(items),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    retry: false,
  });
  const data: ExposureResponse | undefined = query.data;
  const noInvestedAssets = data != null && data.investedWeight <= 0.0005;
  const hasUnclassified = Boolean(
    data &&
      PIE_DIMENSIONS.some(
        (item) => (data.dimensions[item.key]?.unknownWeight ?? 0) > 0.0005,
      ),
  );

  return (
    <Box sx={{ pt: 2.5, borderTop: "1px solid", borderColor: "divider" }}>
      <Stack spacing={2}>
        {data && !noInvestedAssets && items.length > 0 ? (
          <Stack direction="row" justifyContent="flex-end" alignItems="center" sx={{ mb: -1 }}>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={hideUnclassified}
                  onChange={(e) => setHideUnclassified(e.target.checked)}
                  disabled={!hasUnclassified}
                  slotProps={{ input: { "aria-label": "Hide unclassified slices" } }}
                />
              }
              label={
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 650 }}>
                  Hide unclassified
                </Typography>
              }
              sx={{ mr: 0 }}
            />
          </Stack>
        ) : null}
        {items.length === 0 ? (
          <Box
            sx={{
              py: 5,
              textAlign: "center",
              border: "1px dashed",
              borderColor: "divider",
              borderRadius: 1.25,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Add a stock or ETF with a positive weight to see live regions,
              countries, sectors and company charts.
            </Typography>
          </Box>
        ) : query.isError && !data ? (
          <Alert severity="warning" sx={{ borderRadius: 1.25 }}>
            {query.error instanceof Error
              ? query.error.message
              : "Could not build the live exposure charts."}
          </Alert>
        ) : noInvestedAssets ? (
          <Box
            sx={{
              py: 5,
              textAlign: "center",
              border: "1px dashed",
              borderColor: "divider",
              borderRadius: 1.25,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              The portfolio currently holds only cash. Add a stock or ETF to
              populate the live exposure charts.
            </Typography>
          </Box>
        ) : !data ? (
          <Box
            sx={{
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, minmax(0, 1fr))",
                lg: "repeat(4, minmax(0, 1fr))",
              },
            }}
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton
                key={i}
                variant="rounded"
                height={360}
                sx={{ borderRadius: 1.25 }}
              />
            ))}
          </Box>
        ) : (
          <Box
            sx={{
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, minmax(0, 1fr))",
                lg: "repeat(4, minmax(0, 1fr))",
              },
              alignItems: "stretch",
            }}
          >
            {PIE_DIMENSIONS.map((item) => (
              <ExposurePieCard
                key={item.key}
                title={item.title}
                subtitle={item.subtitle}
                dim={data.dimensions[item.key]}
                cashWeight={data.cashWeight}
                hideUnclassified={hideUnclassified}
              />
            ))}
          </Box>
        )}

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
        >
          <Typography variant="caption" color="text.secondary">
            Company exposure uses ETF top holdings only. Percentages in the
            lists are shares of the entered portfolio; the centre of each donut
            is classified share of invested assets.
            {hideUnclassified
              ? " Unclassified slices are hidden, so each donut re-scales the remaining classified rows and cash."
              : ""}
            {query.isError && data
              ? " Showing the last available preview."
              : ""}
          </Typography>
          {items.length === 0 ? null : dirty ? (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ flexShrink: 0 }}
            >
              Save the allocation to update the full exposure report.
            </Typography>
          ) : (
            <Button
              component={RouterLink}
              to={`/portfolios/${portfolioId}/exposure`}
              size="small"
              endIcon={<ArrowForwardRoundedIcon />}
              sx={{ flexShrink: 0 }}
            >
              Open full exposure
            </Button>
          )}
        </Stack>

        {data ? (
          <WarningsAlert warnings={data.warnings} severity="info" />
        ) : null}
      </Stack>
    </Box>
  );
}
