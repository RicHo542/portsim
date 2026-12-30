import { Box, Chip, LinearProgress, Stack, Tooltip, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import type { ExposureDimension, ExposureRow } from "../../types";
import { fmtPct, fmtWeightPct } from "../../format";
import { useAppTokens } from "../../theme";

/** Formats a difference of two decimal weights as percentage points. */
export function fmtDeltaPp(value: number): string {
  const pp = value * 100;
  return `${pp > 0 ? "+" : ""}${pp.toFixed(1)} pp`;
}

export function dimensionLabel(dim: string): string {
  switch (dim) {
    case "region":
      return "Regions";
    case "country":
      return "Countries";
    case "sector":
      return "Sectors";
    case "company":
      return "Companies";
    default:
      return dim;
  }
}

export function ContributorChips({ row }: { row: ExposureRow }) {
  if (!row.contributors?.length) return null;
  const sorted = [...row.contributors].sort((a, b) => b.weight - a.weight);
  const shown = sorted.slice(0, 3);
  const rest = sorted.length - shown.length;
  return (
    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
      {shown.map((c) => (
        <Tooltip key={c.instrumentId} title={`${c.name}: ${fmtWeightPct(c.weight, 2)} of portfolio`}>
          <Chip label={`${c.symbol} ${fmtWeightPct(c.weight, 1)}`} size="small" variant="outlined" sx={{ height: 21, fontSize: "0.66rem" }} />
        </Tooltip>
      ))}
      {rest > 0 ? (
        <Tooltip title={sorted.slice(3).map((c) => `${c.symbol}: ${fmtWeightPct(c.weight, 2)}`).join(" · ")}>
          <Chip label={`+${rest}`} size="small" sx={{ height: 21, fontSize: "0.66rem" }} />
        </Tooltip>
      ) : null}
    </Stack>
  );
}

export function BarList({ dim, emptyText }: { dim: ExposureDimension; emptyText: string }) {
  const theme = useTheme();
  const tokens = useAppTokens();
  if (dim.rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
        {emptyText}
      </Typography>
    );
  }
  return (
    <Stack spacing={1.6}>
      {dim.rows.map((row, i) => (
        <Box key={row.label}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
            <Typography sx={{ fontWeight: 650, fontSize: "0.88rem", minWidth: 0 }} noWrap>
              {row.label}
            </Typography>
            <Typography className="tabular" sx={{ fontWeight: 700, fontSize: "0.86rem", flexShrink: 0 }}>
              {fmtWeightPct(row.weight, 2)}
            </Typography>
          </Stack>
          <Tooltip title={`${row.label}: ${fmtPct(row.weight, 2)} of the portfolio`} placement="top">
            <LinearProgress
              variant="determinate"
              value={Math.min(100, row.weight * 100)}
              sx={{
                mt: 0.7,
                bgcolor: tokens.trackBg,
                "& .MuiLinearProgress-bar": {
                  bgcolor:
                    i === 0
                      ? theme.palette.primary.main
                      : i === 1
                        ? alpha(theme.palette.primary.main, 0.8)
                        : alpha(theme.palette.primary.main, 0.6),
                  borderRadius: "2px",
                },
              }}
            />
          </Tooltip>
          <ContributorChips row={row} />
        </Box>
      ))}
      {dim.unknownWeight > 0.0005 ? (
        <Box>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography sx={{ fontSize: "0.84rem", color: "text.secondary", fontStyle: "italic" }}>Not classified</Typography>
            <Typography className="tabular" sx={{ fontSize: "0.84rem", color: "text.secondary" }}>
              {fmtWeightPct(dim.unknownWeight, 2)}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, dim.unknownWeight * 100)}
            sx={{ mt: 0.7, bgcolor: tokens.trackBg, "& .MuiLinearProgress-bar": { bgcolor: tokens.chart.notClassified, borderRadius: "2px" } }}
          />
        </Box>
      ) : null}
    </Stack>
  );
}

export function CoverageChip({ dim, label }: { dim?: ExposureDimension; label: string }) {
  if (!dim) return null;
  const tip = `${fmtPct(dim.coverage, 1)} of invested assets have classified ${label.toLowerCase()} data. Unclassified: ${fmtWeightPct(dim.unknownWeight, 1)} of the total portfolio (cash and residual “Other” buckets are excluded from the invested base). Company coverage uses ETF top holdings only.`;
  return (
    <Tooltip title={tip}>
      <Chip
        icon={<InfoOutlinedIcon />}
        label={`${fmtPct(dim.coverage, 0)} classified`}
        size="small"
        variant="outlined"
        sx={{ "& .MuiChip-icon": { fontSize: 14 } }}
      />
    </Tooltip>
  );
}
