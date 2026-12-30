import { Box, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { fmtMoney } from "../../format";

export const PRESETS = ["1Y", "3Y", "5Y", "10Y", "MAX", "CUSTOM"] as const;
export type RangeChoice = (typeof PRESETS)[number];

export const axisDate = (value: string) => value.slice(0, 7);
export const axisMoney = (value: number, currency: string) => {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m ${currency}`;
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(0)}k ${currency}`;
  return `${value.toFixed(0)} ${currency}`;
};

export default function FilterBar({
  range,
  setRange,
  mode,
  setMode,
  schedule,
  setSchedule,
  customFrom,
  setCustomFrom,
  customTo,
  setCustomTo,
  startingValue,
  currency,
}: {
  range: RangeChoice;
  setRange: (v: RangeChoice) => void;
  mode: "buy_and_hold" | "rebalanced";
  setMode: (v: "buy_and_hold" | "rebalanced") => void;
  schedule: string;
  setSchedule: (v: string) => void;
  customFrom: string;
  setCustomFrom: (v: string) => void;
  customTo: string;
  setCustomTo: (v: string) => void;
  startingValue: number;
  currency: string;
}) {
  return (
    <Paper sx={{ p: 2.5, borderRadius: 1.5 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", lg: "row" }} spacing={2} alignItems={{ xs: "flex-start", lg: "center" }} justifyContent="space-between">
          <Box>
            <Typography variant="h6" component="h2">
              Historical performance
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              Daily total-return history in the portfolio base currency, shown as growth of a {fmtMoney(startingValue, currency)} starting portfolio.
            </Typography>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={range}
            onChange={(_, v: RangeChoice | null) => v && setRange(v)}
            aria-label="Performance timeframe"
            sx={{ flexWrap: "wrap", "& .MuiToggleButton-root": { px: 1.5, py: 0.6, fontWeight: 650, borderColor: "divider" } }}
          >
            {PRESETS.map((r) => (
              <ToggleButton key={r} value={r} aria-label={`Timeframe ${r === "CUSTOM" ? "custom" : r}`}>
                {r === "CUSTOM" ? "Custom" : r === "MAX" ? "Max" : r}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>

        {range === "CUSTOM" ? (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              type="date"
              label="From"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
              sx={{ maxWidth: { sm: 210 } }}
            />
            <TextField
              type="date"
              label="To"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
              sx={{ maxWidth: { sm: 210 } }}
            />
          </Stack>
        ) : null}

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ xs: "stretch", sm: "center" }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            onChange={(_, v: "buy_and_hold" | "rebalanced" | null) => v && setMode(v)}
            aria-label="Simulation mode"
            sx={{ "& .MuiToggleButton-root": { px: 1.5, py: 0.55, fontWeight: 650, borderColor: "divider" } }}
          >
            <ToggleButton value="buy_and_hold">Buy &amp; hold</ToggleButton>
            <ToggleButton value="rebalanced">Periodically rebalanced</ToggleButton>
          </ToggleButtonGroup>
          {mode === "rebalanced" ? (
            <TextField select label="Rebalance cadence" value={schedule} onChange={(e) => setSchedule(e.target.value)} sx={{ minWidth: 170 }}>
              <MenuItem value="monthly">Monthly</MenuItem>
              <MenuItem value="quarterly">Quarterly</MenuItem>
              <MenuItem value="semiannual">Semi-annual</MenuItem>
              <MenuItem value="annual">Annual</MenuItem>
            </TextField>
          ) : null}
          <Typography variant="caption" color="text.secondary">
            {mode === "buy_and_hold"
              ? "Initial weights drift with market moves."
              : "Weights are reset to the saved allocation at each period end."}
          </Typography>
        </Stack>
      </Stack>
    </Paper>
  );
}
