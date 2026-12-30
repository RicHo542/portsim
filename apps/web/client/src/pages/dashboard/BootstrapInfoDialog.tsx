import type { ReactNode } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import type { SimulationResponse } from "../../types";
import { fmtCompactMoney, fmtDate, fmtMoney, fmtNumber, fmtPct, fmtYears } from "../../format";
import { useAppTokens } from "../../theme";

interface Props {
  open: boolean;
  onClose: () => void;
  sim: SimulationResponse | undefined;
  currency: string;
  targetAmount: number;
  chance: number | null | undefined;
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", lineHeight: 1.25, fontSize: "0.6rem" }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 650, lineHeight: 1.35, overflowWrap: "anywhere" }}>
        {value}
      </Typography>
    </Box>
  );
}

function MethodBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
        {children}
      </Typography>
    </Box>
  );
}

export default function BootstrapInfoDialog({ open, onClose, sim, currency, targetAmount, chance }: Props) {
  const tokens = useAppTokens();
  return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
          <DialogTitle sx={{ pb: 1 }}>How the range of outcomes is calculated</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                The bootstrap does not extrapolate one average growth rate. It asks what your plan would look like if the future resembled many different
                re-orderings of actual months from the selected historical window. That produces a range of outcomes instead of a single number.
              </Typography>

              {sim?.available && sim.window ? (
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: 1.25,
                    border: "1px solid",
                    borderColor: "divider",
                    bgcolor: tokens.surfaceMutedStrong,
                  }}
                >
                  <Typography variant="overline" color="text.secondary" sx={{ display: "block", lineHeight: 1.3 }}>
                    This simulation
                  </Typography>
                  <Box
                    sx={{
                      display: "grid",
                      gap: 1.25,
                      gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", md: "repeat(3, minmax(0,1fr))" },
                      mt: 0.75,
                    }}
                  >
                    <InfoItem label="Paths" value={`${fmtNumber(sim.inputs.paths, 0)} complete simulated futures`} />
                    <InfoItem label="Horizon" value={`${sim.inputs.years} years · ${fmtNumber(sim.inputs.years * 12, 0)} monthly steps`} />
                    <InfoItem
                      label="Sampled history"
                      value={`${fmtDate(sim.window.startDate)} → ${fmtDate(sim.window.endDate)} · ${sim.window.months} monthly returns (${fmtYears(sim.window.years)})`}
                    />
                    <InfoItem
                      label="Sampling"
                      value={
                        sim.inputs.blockMonths > 1
                          ? `${sim.inputs.blockMonths}-month consecutive blocks, drawn with replacement`
                          : sim.singleMonthFallback
                            ? "Individual months with replacement (short-history fallback)"
                            : "Individual months with replacement"
                      }
                    />
                    <InfoItem
                      label="Plan rules"
                      value={`${fmtMoney(sim.inputs.monthlyContribution, currency)}/month added monthly · rebalanced every ${sim.inputs.rebalanceEveryMonths} months`}
                    />
                    <InfoItem
                      label="Target"
                      value={
                        targetAmount > 0
                          ? `${fmtCompactMoney(targetAmount, currency)} · ${chance != null ? `${fmtPct(chance, 0)} of paths finish at or above it` : "chance unavailable"}`
                          : "No target amount set"
                      }
                    />
                  </Box>
                </Box>
              ) : null}

              <MethodBlock title="1. Build one table of real monthly returns">
                For each holding, the month-end adjusted close is converted into {currency} using that day's FX rate. The monthly total return is the change
                from the previous month-end. Cash returns 0% in {currency}. Only months inside the selected lookback where every holding has a usable return
                are kept. Each row of the table is one real historical month and contains every holding's return for that same month, so co-movement — such as
                a broad market fall or a bond/equity divergence — stays intact.
              </MethodBlock>

              <MethodBlock title="2. Generate many alternative histories">
                Each simulated path is a complete future over your horizon. At every monthly step Portsim draws one historical row (with replacement) and
                applies that row's actual returns to the corresponding holdings. By default it draws consecutive{" "}
                {sim?.available && sim.inputs.blockMonths > 1 ? `${sim.inputs.blockMonths}-month` : "12-month"} blocks rather than isolated months, so
                multi-month crises and recoveries stay grouped together. Because sampling is with replacement,
                the same historical month can appear several times in one path and some months may never appear. With 12–23 common monthly returns it falls
                back to drawing individual months; with fewer than 12 the simulation is unavailable.
              </MethodBlock>

              <MethodBlock title="3. Apply your savings plan">
                Every path starts with the saved initial capital allocated across the current weights. Each month applies that row's returns, then adds the
                monthly contribution in proportion to the saved weights. At the end of every {sim?.inputs.rebalanceEveryMonths ?? 12}th month the holdings
                are rebalanced back to those weights. Fees, taxes and inflation are not added beyond what is already embedded in the historical prices.
              </MethodBlock>

              <MethodBlock title="4. Summarise the distribution">
                At each point in time, the {sim?.inputs.paths ? fmtNumber(sim.inputs.paths, 0) : "simulated"} values are sorted. The 10th, 25th, 50th (median),
                75th and 90th percentiles form the fan chart. The final values form the histogram. The deterministic line is a reference computed from the
                single weighted-average CAGR; the simulated median can finish below it because volatile returns compound to less than a smooth average of the
                same size. <b>Chance to reach target</b> is simply the share of paths whose ending value is at or above the target.
              </MethodBlock>

              <MethodBlock title="What it assumes — and what it does not">
                The result assumes the future resembles random re-orderings of this historical window. It is a range based on past volatility, not a forecast or
                a guarantee. Correlations and volatility can change, and a short or unusual window carries more weight than a long one. Manual CAGR overrides
                affect only the deterministic projection and are not applied to the simulated returns; the simulation always uses actual common history. If
                common history is too short for the selected lookback, or the plan is cash-only, the section explains why it cannot run while the single-rate
                projection remains available.
              </MethodBlock>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button variant="contained" onClick={onClose}>
              Got it
            </Button>
          </DialogActions>
        </Dialog>
  );
}
