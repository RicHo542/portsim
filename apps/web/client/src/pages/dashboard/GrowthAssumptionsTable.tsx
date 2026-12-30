import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Chip,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import type { GrowthAssumption, ProjectionWindowMode } from "../../types";
import { fmtDate, fmtPct, fmtWeightPct, fmtYears, LOOKBACK_OPTIONS } from "../../format";

interface Props {
  assumptions: GrowthAssumption[];
  missingAssumptions: string[];
  growthOverrides: Record<string, number>;
  portfolioId: string;
  windowMode: ProjectionWindowMode;
  overrideError: string | null;
  onOverride: (instrumentId: string, raw: string, inputEl: HTMLInputElement, previous: number | undefined) => void;
}

function sourceChip(a: GrowthAssumption) {
  switch (a.source) {
    case "historical":
      return <Chip label="Historical CAGR" size="small" color="primary" variant="outlined" />;
    case "manual":
      return <Chip label="Manual override" size="small" color="warning" variant="outlined" />;
    case "cash":
      return <Chip label="Cash · 0%" size="small" variant="outlined" />;
    default:
      return <Chip label="Missing" size="small" color="error" />;
  }
}

export default function GrowthAssumptionsTable({
  assumptions,
  missingAssumptions,
  growthOverrides,
  portfolioId,
  windowMode,
  overrideError,
  onOverride,
}: Props) {
  return (
                <Box>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "flex-start", sm: "baseline" }} justifyContent="space-between" sx={{ mb: 1 }}>
              <Box>
                <Typography variant="subtitle1" component="h4" sx={{ fontWeight: 700 }}>
                  Growth assumptions
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Leave the override blank to use history. Enter annual percent to override or fill a gap. Use the history icon on a row to open its full
                  Position overview in the Holdings tab.
                </Typography>
              </Box>
            </Stack>
            {overrideError ? (
              <Alert severity="error" sx={{ mb: 1.25, borderRadius: 1.25 }}>
                {overrideError}
              </Alert>
            ) : null}
            <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
              <Table size="small" sx={{ minWidth: 940 }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 78 }}>History</TableCell>
                    <TableCell>Holding</TableCell>
                    <TableCell align="right">Weight</TableCell>
                    <TableCell align="right">Used CAGR</TableCell>
                    <TableCell>Source</TableCell>
                    <TableCell>Window used</TableCell>
                    <TableCell align="right" sx={{ width: 150 }}>
                      Override % / yr
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {assumptions.map((a) => {
                    const override = growthOverrides[a.instrumentId];
                    const overrideStr = override !== undefined ? String(Number((override * 100).toFixed(3))) : "";
                    return (
                      <TableRow key={a.instrumentId} hover>
                        <TableCell>
                          <Tooltip title="Open full Position overview in the Holdings tab">
                            <IconButton
                              component={RouterLink}
                              to={`/portfolios/${portfolioId}/holdings?holding=${a.instrumentId}`}
                              size="small"
                              aria-label={`Open holding history for ${a.symbol}`}
                            >
                              <HistoryRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                        <TableCell>
                          <Typography sx={{ fontWeight: 700, fontSize: "0.86rem", lineHeight: 1.25 }} noWrap>
                            {a.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 600 }}>
                            {a.symbol}
                          </Typography>
                        </TableCell>
                        <TableCell align="right" className="tabular">
                          {fmtWeightPct(a.weight, 1)}
                        </TableCell>
                        <TableCell align="right" className="tabular">
                          <Typography component="span" sx={{ fontWeight: 700, color: a.cagr == null ? "error.main" : "text.primary" }}>
                            {a.cagr == null ? "missing" : fmtPct(a.cagr, 2, true)}
                          </Typography>
                        </TableCell>
                        <TableCell>{sourceChip(a)}</TableCell>
                        <TableCell>
                          {a.windowStart && a.windowEnd ? (
                            <Tooltip title={`Available history: ${fmtYears(a.availableYears)}. ${windowMode === "common" ? "Common window across holdings." : "Each holding uses its own history."}`}>
                              <Box>
                                <Typography variant="caption" sx={{ display: "block", fontWeight: 650, lineHeight: 1.35, whiteSpace: "nowrap" }}>
                                  {fmtDate(a.windowStart)} → {fmtDate(a.windowEnd)}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.35 }}>
                                  {fmtYears(a.windowYears)} · {windowMode === "common" ? "Common window" : "Per-holding"}
                                </Typography>
                              </Box>
                            </Tooltip>
                          ) : (
                            <Box>
                              <Typography variant="caption" sx={{ display: "block", fontWeight: 650, lineHeight: 1.35 }}>
                                {a.kind === "cash" ? "Cash · no market history" : a.source === "manual" ? "Manual override" : "No window"}
                              </Typography>
                              {a.kind !== "cash" ? (
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.35 }}>
                                  Available: {fmtYears(a.availableYears)}
                                </Typography>
                              ) : null}
                            </Box>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title={override !== undefined ? "Clear override and use historical CAGR" : "Optional manual annual growth assumption in percent"}>
                            <TextField
                              key={`${a.instrumentId}-${overrideStr}`}
                              defaultValue={overrideStr}
                              placeholder={a.cagr != null && a.source !== "manual" ? String(Number((a.cagr * 100).toFixed(2))) : "e.g. 6.5"}
                              onBlur={(e) => onOverride(a.instrumentId, e.target.value, e.target as HTMLInputElement, override)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                              }}
                              sx={{ width: 112, "& input": { textAlign: "right" }, "& input::placeholder": { color: a.source === "missing" ? "warning.main" : "text.disabled", opacity: 1 } }}
                              slotProps={{
                                htmlInput: { inputMode: "decimal", "aria-label": `Manual annual return for ${a.symbol}` },
                                input: { endAdornment: <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>%</Typography> },
                              }}
                            />
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
            {missingAssumptions.length > 0 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Choose a shorter growth lookback or a different history window above; lookback choices are{" "}
                {LOOKBACK_OPTIONS.map((o) => o.label.toLowerCase()).join(", ")}. The Position overview stays available per holding even when the
                portfolio-wide assumption is incomplete.
              </Typography>
            ) : null}
                </Box>
  );
}
