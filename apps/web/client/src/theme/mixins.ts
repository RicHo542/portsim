import { alpha, type Theme } from "@mui/material/styles";
import type { ChartTokens } from "./tokens";

/** Shared semantic colors for instrument-kind badges (ETF / stock / cash). */
export function instrumentKindStyle(theme: Theme, kind: string) {
  if (kind === "etf") {
    return { color: theme.palette.primary.main, bgcolor: alpha(theme.palette.primary.main, 0.1) };
  }
  if (kind === "stock") {
    return { color: theme.palette.info.main, bgcolor: alpha(theme.palette.info.main, 0.1) };
  }
  if (kind === "other") {
    return { color: theme.palette.warning.main, bgcolor: alpha(theme.palette.warning.main, 0.14) };
  }
  return { color: theme.palette.text.secondary, bgcolor: alpha(theme.palette.text.primary, 0.07) };
}

/** Shared ECharts tooltip styling so every chart follows the active theme. */
export function chartTooltipStyle(chart: ChartTokens, fontSize = 12) {
  return {
    backgroundColor: chart.tooltipBg,
    borderWidth: 0,
    textStyle: { color: chart.tooltipText, fontSize },
  };
}
