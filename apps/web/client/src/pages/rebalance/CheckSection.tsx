import {
  Alert,
  Box,
  Chip,
  Paper,
  Skeleton,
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
import type { RebalanceCheckResponse } from "../../types";
import { fmtDate, fmtMoney, fmtPct, fmtWeightPct } from "../../format";
import { useAppTokens } from "../../theme";
import { ErrorPanel, WarningsAlert } from "../../components/Feedback";
import GuardrailList from "./GuardrailList";
import { actionChipColor, fmtDriftPp } from "./rebalanceDraft";

export default function CheckSection({
  check,
  loading,
  error,
  onRetry,
  checkValue,
  setCheckValue,
  currency,
  dirty,
  hasConstraints,
  guardrailsAvailable,
}: {
  check?: RebalanceCheckResponse;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  checkValue: string;
  setCheckValue: (v: string) => void;
  currency: string;
  dirty: boolean;
  hasConstraints: boolean;
  guardrailsAvailable: boolean;
}) {
  const tokens = useAppTokens();
  return (
    <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", md: "center" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="h6" component="h2">
                Current check &amp; trade preview
              </Typography>
              {check ? (
                <Chip
                  icon={
                    <Box
                      component="span"
                      sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: check.breached ? "warning.main" : "success.main", ml: 1.1 }}
                    />
                  }
                  label={check.breached ? "Rebalance indicated" : "Within bands"}
                  size="small"
                  color={check.breached ? "warning" : "success"}
                  variant="outlined"
                />
              ) : null}
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 760 }}>
              Compares the saved allocation with the saved target weights at latest prices and turns the gap into buy and sell amounts.
            </Typography>
          </Box>
          <TextField
            label={`Portfolio value (${currency})`}
            type="number"
            value={checkValue}
            onChange={(e) => setCheckValue(e.target.value)}
            sx={{ width: 190 }}
            helperText="Used to size trades; defaults to initial capital."
          />
        </Stack>

        {dirty ? (
          <Alert severity="info" sx={{ borderRadius: 1.25 }}>
            Showing the saved policy. Save your target or band edits above to update this check.
          </Alert>
        ) : null}
        {error ? <ErrorPanel title="Could not evaluate the rebalancing policy" error={error} onRetry={onRetry} /> : null}
        {loading && !check ? <Skeleton variant="rounded" height={260} sx={{ borderRadius: 1.25 }} /> : null}

        {check ? (
          <>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip label={`Next scheduled review: ${fmtDate(check.nextReviewDate)}`} size="small" />
              <Chip label={`Last scheduled review: ${fmtDate(check.lastReviewDate)}`} size="small" variant="outlined" />
              <Chip label={`As of ${check.asOf ? fmtDate(check.asOf) : "—"}`} size="small" variant="outlined" />
              <Chip label={`Turnover ${fmtPct(check.totalTurnover, 2)}`} size="small" variant="outlined" />
              <Chip label={`Estimated cost ${fmtMoney(check.estimatedCost, currency)}`} size="small" variant="outlined" />
            </Stack>

            <WarningsAlert warnings={check.warnings} severity="info" />

            <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
              <Table size="small" sx={{ minWidth: 820 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Instrument</TableCell>
                    <TableCell align="right">Current</TableCell>
                    <TableCell align="right">Target</TableCell>
                    <TableCell align="right">Drift</TableCell>
                    <TableCell>Band</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell align="right">Trade amount</TableCell>
                    <TableCell align="right">Approx. shares</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {check.rows.map((row) => (
                    <TableRow key={row.instrumentId} hover>
                      <TableCell>
                        <Typography sx={{ fontWeight: 700, fontSize: "0.86rem", lineHeight: 1.25 }} noWrap title={row.name}>
                          {row.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 600 }}>
                          {row.symbol}
                        </Typography>
                      </TableCell>
                      <TableCell align="right" className="tabular">
                        {fmtWeightPct(row.currentWeight, 2)}
                      </TableCell>
                      <TableCell align="right" className="tabular">
                        {fmtWeightPct(row.targetWeight, 2)}
                      </TableCell>
                      <TableCell align="right" className="tabular" sx={{ fontWeight: 650 }}>
                        {fmtDriftPp(row.drift)}
                      </TableCell>
                      <TableCell>
                        {row.breached ? <Chip label="Outside band" size="small" color="warning" /> : <Chip label="Within band" size="small" variant="outlined" />}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Chip label={row.action} size="small" color={actionChipColor(row.action)} variant={row.action === "Hold" ? "outlined" : "filled"} />
                        </Stack>
                      </TableCell>
                      <TableCell align="right" className="tabular" sx={{ fontWeight: 650, color: row.tradeAmount > 0 ? "primary.main" : row.tradeAmount < 0 ? "error.main" : "text.secondary" }}>
                        {row.action === "Hold" ? "—" : fmtMoney(row.tradeAmount, currency)}
                        {row.belowMinimum ? (
                          <Tooltip title={`Below the ${fmtMoney(check.minTrade, currency)} minimum trade size; it would leave residual drift.`}>
                            <Chip label="below min" size="small" color="warning" variant="outlined" sx={{ ml: 1, height: 20, fontSize: "0.62rem" }} />
                          </Tooltip>
                        ) : null}
                      </TableCell>
                      <TableCell align="right" className="tabular">
                        {row.approxShares != null ? row.approxShares.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Typography variant="caption" color="text.secondary">
              Values use the latest available adjusted prices. Buy and sell amounts net to zero by construction. Share counts are approximate because the
              portfolio is modelled with fractional units; minimum trade sizes flag residual drift rather than altering the target math.
            </Typography>

            <Box>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, mb: 0.5 }}>
                Exposure guardrail check
              </Typography>
              {!hasConstraints ? (
                <Alert severity="info" sx={{ borderRadius: 1.25 }}>
                  No exposure guardrails are defined. Add limits on regions, countries, sectors or companies above to check the target mix and the current
                  portfolio.
                </Alert>
              ) : !guardrailsAvailable ? (
                <Alert severity="info" sx={{ borderRadius: 1.25 }}>
                  Add and save at least one guardrail to see the target and current checks.
                </Alert>
              ) : (
                <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, mt: 1 }}>
                  <Box sx={{ p: 2, borderRadius: 1.25, bgcolor: tokens.surfaceMutedStrong, border: "1px solid", borderColor: "divider" }}>
                    <Typography sx={{ fontWeight: 700, fontSize: "0.9rem", mb: 1 }}>Target mix</Typography>
                    <GuardrailList items={check.targetGuardrails} empty="No target guardrails evaluated." />
                    {check.targetExposureWarnings.length > 0 ? (
                      <Box sx={{ mt: 1.25 }}>
                        <WarningsAlert warnings={check.targetExposureWarnings} severity="info" />
                      </Box>
                    ) : null}
                  </Box>
                  <Box sx={{ p: 2, borderRadius: 1.25, bgcolor: tokens.surfaceMutedStrong, border: "1px solid", borderColor: "divider" }}>
                    <Typography sx={{ fontWeight: 700, fontSize: "0.9rem", mb: 1 }}>Current saved mix</Typography>
                    <GuardrailList items={check.currentGuardrails} empty="No current guardrails evaluated." />
                  </Box>
                </Box>
              )}
            </Box>
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}
