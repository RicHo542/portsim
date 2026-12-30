import { useMemo } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import StarBorderRoundedIcon from "@mui/icons-material/StarBorderRounded";
import type { EChartsOption } from "echarts";
import { fetchPerformance } from "../../api";
import type { Portfolio } from "../../types";
import { fmtMoney, fmtPct } from "../../format";
import EChart from "../../components/EChart";
import { useAppTokens, useChartTokens } from "../../theme";

function sparkOption(values: number[], positive: boolean, chart: { positive: string; negative: string }): EChartsOption {
  const color = positive ? chart.positive : chart.negative;
  return {
    animation: false,
    grid: { left: 0, right: 0, top: 6, bottom: 0 },
    xAxis: { type: "category", show: false, boundaryGap: false, data: values.map((_, i) => i) },
    yAxis: { type: "value", show: false, scale: true },
    tooltip: { show: false },
    series: [
      {
        type: "line",
        data: values,
        smooth: 0.35,
        symbol: "none",
        silent: true,
        lineStyle: { width: 2, color },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: color + "33" },
              { offset: 1, color: color + "00" },
            ],
          },
        },
      },
    ],
  };
}

export default function PortfolioCard({
  portfolio,
  selected,
  selectionDisabled,
  onToggle,
  onToggleFavorite,
  onEditTags,
  onDuplicate,
  onDelete,
  duplicating,
  favoriteBusy,
}: {
  portfolio: Portfolio;
  selected: boolean;
  selectionDisabled: boolean;
  onToggle: () => void;
  onToggleFavorite: () => void;
  onEditTags: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  duplicating: boolean;
  favoriteBusy: boolean;
}) {
  const tokens = useAppTokens();
  const chart = useChartTokens();
  const invested = portfolio.holdings.filter((h) => h.instrument.kind !== "cash").reduce((sum, h) => sum + h.weight, 0);
  const cash = portfolio.holdings.filter((h) => h.instrument.kind === "cash").reduce((sum, h) => sum + h.weight, 0);
  const perf = useQuery({
    queryKey: ["performance", portfolio.id, "1Y", "spark"],
    queryFn: () => fetchPerformance(portfolio.id, { range: "1Y", initialCapital: 10000 }),
    staleTime: 60_000,
    retry: false,
  });
  const ret = perf.data?.metrics.totalReturn;
  const positive = (ret ?? 0) >= 0;
  const values = useMemo(() => perf.data?.series.map((p) => p.value) ?? [], [perf.data]);
  const option = useMemo(() => sparkOption(values, positive, chart), [values, positive, chart]);

  return (
    <Card
      sx={{
        position: "relative",
        transition: "transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease",
        borderColor: selected ? "primary.main" : undefined,
        boxShadow: selected ? tokens.cardHoverShadow : undefined,
        "&:hover": { transform: "translateY(-2px)" },
        display: "flex",
        flexDirection: "column",
      }}
    >
      <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1.5, flexGrow: 1, height: "100%" }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.5 }}>
              <Chip label={portfolio.baseCurrency} size="small" color="primary" variant="outlined" />
              <Typography variant="caption" color="text.secondary">
                {portfolio.holdings.length} positions
              </Typography>
            </Stack>
            <Tooltip title="Open portfolio">
              <Typography
                component={RouterLink}
                to={`/portfolios/${portfolio.id}`}
                variant="h6"
                sx={{ color: "text.primary", textDecoration: "none", display: "inline-block", lineHeight: 1.25, "&:hover": { color: "primary.main" } }}
              >
                {portfolio.name}
              </Typography>
            </Tooltip>
            {portfolio.tags.length > 0 ? (
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                {portfolio.tags.map((tag) => (
                  <Chip key={tag} label={tag} size="small" variant="outlined" color="secondary" sx={{ height: 21, fontSize: "0.66rem" }} />
                ))}
              </Stack>
            ) : null}
          </Box>
          <Stack direction="row" spacing={0.25} alignItems="center" sx={{ flexShrink: 0 }}>
            <Tooltip title={portfolio.favorite ? "Remove from favourites" : "Add to favourites"}>
              <span>
                <IconButton
                  size="small"
                  onClick={onToggleFavorite}
                  disabled={favoriteBusy}
                  aria-label={portfolio.favorite ? `Remove ${portfolio.name} from favourites` : `Add ${portfolio.name} to favourites`}
                  sx={{ color: portfolio.favorite ? chart.accent : "text.secondary" }}
                >
                  {portfolio.favorite ? <StarRoundedIcon fontSize="small" /> : <StarBorderRoundedIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={selected ? "Remove from comparison" : selectionDisabled ? "You can compare up to 4 portfolios" : "Select for comparison"}>
              <span>
                <Checkbox
                  checked={selected}
                  onChange={onToggle}
                  disabled={!selected && selectionDisabled}
                  slotProps={{ input: { "aria-label": `Select ${portfolio.name} for comparison` } }}
                  sx={{ p: 0.5 }}
                />
              </span>
            </Tooltip>
          </Stack>
        </Stack>

        <Box sx={{ minHeight: 62 }}>
          {perf.isLoading ? (
            <Skeleton variant="rounded" height={62} sx={{ borderRadius: 1 }} />
          ) : perf.isError ? (
            <Box sx={{ height: 62, display: "grid", placeItems: "center", bgcolor: tokens.surfaceInset, borderRadius: 1 }}>
              <Typography variant="caption" color="text.secondary">
                No chart yet
              </Typography>
            </Box>
          ) : (
            <Box onClick={() => undefined} sx={{ pointerEvents: "none" }}>
              <EChart option={option} height={62} aria-label={`${portfolio.name} one-year performance`} />
            </Box>
          )}
        </Box>

        <Stack direction="row" alignItems="baseline" spacing={1}>
          <Typography
            className="tabular"
            sx={{ fontWeight: 800, fontSize: "1.45rem", letterSpacing: "-0.02em", color: ret == null ? "text.secondary" : positive ? chart.positive : chart.negative }}
          >
            {ret == null ? "—" : fmtPct(ret, 2, true)}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            1Y total return
          </Typography>
        </Stack>

        <Divider />

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip label={`Invested ${fmtPct(invested, 0)}`} size="small" color="primary" variant="outlined" />
          {cash > 0.0005 ? <Chip label={`Cash ${fmtPct(cash, 0)}`} size="small" variant="outlined" /> : null}
        </Stack>

        <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
          {portfolio.holdings.slice(0, 4).map((h) => (
            <Chip
              key={h.instrument.id}
              size="small"
              label={`${h.instrument.symbol} ${(h.weight * 100).toFixed(0)}%`}
              variant="outlined"
            />
          ))}
          {portfolio.holdings.length > 4 ? <Chip size="small" label={`+${portfolio.holdings.length - 4}`} /> : null}
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ mt: "auto", pt: 0.5 }}>
          Start {fmtMoney(portfolio.initialCapital, portfolio.baseCurrency)} · Target{" "}
          {portfolio.targetAmount > 0 ? fmtMoney(portfolio.targetAmount, portfolio.baseCurrency) : "not set"} in {portfolio.targetYears} yrs
          {portfolio.monthlyContribution > 0 ? ` · ${fmtMoney(portfolio.monthlyContribution, portfolio.baseCurrency)}/mo` : ""}
        </Typography>
      </CardContent>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: 2,
          py: 1.25,
          borderTop: "1px solid",
          borderColor: "divider",
          bgcolor: tokens.surfaceMuted,
        }}
      >
        <Button
          component={RouterLink}
          to={`/portfolios/${portfolio.id}`}
          endIcon={<ArrowForwardRoundedIcon />}
          size="small"
          sx={{ ml: -0.75 }}
        >
          Open dashboard
        </Button>
        <Box>
          <Tooltip title="Edit tags">
            <IconButton size="small" onClick={onEditTags} aria-label={`Edit tags for ${portfolio.name}`}>
              <LocalOfferOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Duplicate portfolio">
            <span>
              <IconButton size="small" onClick={onDuplicate} disabled={duplicating} aria-label={`Duplicate ${portfolio.name}`}>
                <ContentCopyRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Delete portfolio">
            <IconButton size="small" onClick={onDelete} aria-label={`Delete ${portfolio.name}`} sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}>
              <DeleteOutlineRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
    </Card>
  );
}
