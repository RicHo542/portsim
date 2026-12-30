import type { ReactNode } from "react";
import { Box, TableCell, TableRow, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import type { ComparePortfolio } from "../../types";
import { useChartTokens } from "../../theme";
import { formatMetricDelta, isImprovement, type MetricRow } from "./compareModel";

export default function MetricTableRow({
  row,
  cols,
  baselineId,
  currency,
}: {
  row: MetricRow;
  cols: ComparePortfolio[];
  baselineId: string;
  currency: string;
}) {
  const theme = useTheme();
  const chart = useChartTokens();
  const baseline = cols.find((p) => p.id === baselineId);
  const values = row.numeric
    ? cols
        .map((p) => ({ id: p.id, value: row.numeric!(p) }))
        .filter((v): v is { id: string; value: number } => v.value != null && Number.isFinite(v.value))
    : [];
  let bestId = "";
  let worstId = "";
  if (values.length > 1 && row.dir && row.dir !== "none") {
    const sorted = [...values].sort((a, b) => a.value - b.value);
    if (sorted[0].value !== sorted[sorted.length - 1].value) {
      if (row.dir === "high") {
        bestId = sorted[sorted.length - 1].id;
        worstId = sorted[0].id;
      } else {
        bestId = sorted[0].id;
        worstId = sorted[sorted.length - 1].id;
      }
    }
  }
  const baseValue = baseline && row.numeric ? row.numeric(baseline) : null;

  return (
    <TableRow hover>
      <TableCell sx={{ color: "text.secondary", fontWeight: 600 }}>{row.label}</TableCell>
      {cols.map((p) => {
        const value = row.numeric ? row.numeric(p) : null;
        const isBaseline = p.id === baselineId;
        const isBest = p.id === bestId;
        const isWorst = p.id === worstId;
        let deltaNode: ReactNode = null;
        if (!isBaseline && baseline && baseValue != null && value != null && row.delta) {
          const diff = value - baseValue;
          const improvement = row.dir ? isImprovement(diff, row.dir) : null;
          const color = improvement === true ? chart.positive : improvement === false ? chart.negative : "text.secondary";
          deltaNode = (
            <Typography variant="caption" className="tabular" sx={{ display: "block", mt: 0.25, color, fontWeight: 600, whiteSpace: "nowrap" }}>
              {formatMetricDelta(diff, row.delta, currency)} vs baseline
            </Typography>
          );
        }
        return (
          <TableCell
            key={p.id}
            align="right"
            className="tabular"
            sx={{
              fontWeight: 600,
              bgcolor: isBest
                ? alpha(theme.palette.primary.main, 0.09)
                : isWorst
                  ? alpha(theme.palette.error.main, 0.06)
                  : isBaseline
                    ? alpha(theme.palette.info.main, 0.045)
                    : undefined,
            }}
          >
            <Box component="span" sx={{ display: "block", fontWeight: isBest ? 750 : 600 }}>
              {row.render(p)}
            </Box>
            {deltaNode}
          </TableCell>
        );
      })}
    </TableRow>
  );
}
