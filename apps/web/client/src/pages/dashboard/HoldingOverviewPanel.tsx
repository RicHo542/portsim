import { useMemo } from "react";
import { Alert, Box, Chip, Stack, Typography } from "@mui/material";
import type { HoldingOverviewResponse } from "../../types";
import { fmtDate, fmtMoney, fmtNumber, fmtPct, fmtYears } from "../../format";
import EChart from "../../components/EChart";
import { WarningsAlert } from "../../components/Feedback";
import { useAppTokens, useChartTokens } from "../../theme";
import { growthOption, monthlyHistogramOption, yearlyOption } from "./holdingCharts";

interface Props {
  data: HoldingOverviewResponse;
}

function fmtMonth(key: string): string {
  if (!key) return "—";
  const [y, m] = key.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return key;
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

function appliedSourceLabel(source: HoldingOverviewResponse["applied"]["source"]): string {
  switch (source) {
    case "historical":
      return "Historical CAGR";
    case "manual":
      return "Manual override";
    case "cash":
      return "Cash · 0%";
    default:
      return "Missing history";
  }
}

function StatBlock({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Box
      sx={{
        minWidth: 0,
        p: 1.25,
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", lineHeight: 1.3, fontSize: "0.62rem" }}>
        {label}
      </Typography>
      <Typography className="tabular" sx={{ fontWeight: 750, fontSize: "1rem", mt: 0.25, lineHeight: 1.25, overflowWrap: "anywhere" }}>
        {value}
      </Typography>
      {sub ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25, lineHeight: 1.35 }}>
          {sub}
        </Typography>
      ) : null}
    </Box>
  );
}

export default function HoldingOverviewPanel({ data }: Props) {
  const tokens = useAppTokens();
  const chart = useChartTokens();
  const currency = data.baseCurrency;
  const applied = data.applied;
  const full = data.fullHistory;
  const isCash = data.kind === "cash";

  const growth = useMemo(() => (!isCash && data.growth.length > 1 ? growthOption(data, currency, chart) : null), [data, currency, chart, isCash]);
  const yearly = useMemo(() => (!isCash && data.yearly.returns.length > 0 ? yearlyOption(data, chart) : null), [data, chart, isCash]);
  const monthlyHist = useMemo(
    () => (!isCash && data.monthly.histogram.length > 0 && data.monthly.totalMonths > 0 ? monthlyHistogramOption(data, chart) : null),
    [data, chart, isCash],
  );

  const appliedWindowText =
    applied.source === "historical" && applied.windowStart && applied.windowEnd
      ? `${fmtDate(applied.windowStart)} → ${fmtDate(applied.windowEnd)}`
      : applied.source === "manual"
        ? "Manual assumption"
        : applied.source === "cash"
          ? "Cash · no market window"
          : "Not available";
  const appliedWindowSub =
    applied.source === "historical"
      ? `${fmtYears(applied.windowYears)} · ${applied.windowMode === "common" ? "common window" : "per-holding history"}`
      : applied.source === "missing" && applied.warning
        ? applied.warning
        : "No historical lookback applied";

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 2.25 }, bgcolor: tokens.surfaceMuted }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
        <Box>
          <Typography variant="subtitle1" component="h4" sx={{ fontWeight: 750, lineHeight: 1.25 }}>
            Position overview — {data.symbol}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {data.name} · full available history in {currency}
          </Typography>
        </Box>
        <Chip
          label={appliedSourceLabel(applied.source)}
          size="small"
          color={applied.source === "historical" ? "primary" : applied.source === "manual" ? "warning" : applied.source === "missing" ? "error" : "default"}
          variant="outlined"
        />
      </Stack>

      <WarningsAlert warnings={[...data.warnings, ...(applied.warning ? [applied.warning] : [])]} severity="info" />

      <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, mt: 1.5 }}>
        <StatBlock
          label="Applied CAGR"
          value={applied.cagr == null ? "—" : fmtPct(applied.cagr, 2, true)}
          sub={applied.source === "historical" ? "Used in the deterministic projection" : appliedSourceLabel(applied.source)}
        />
        <StatBlock
          label="Full-history CAGR"
          value={full.cagr == null ? "—" : fmtPct(full.cagr, 2, true)}
          sub={full.startDate ? `${fmtDate(full.startDate)} → ${fmtDate(full.endDate)} · ${fmtYears(full.years)}` : "No usable market history"}
        />
        <StatBlock label="Applied window" value={appliedWindowText} sub={appliedWindowSub} />
        <StatBlock
          label="Max drawdown"
          value={isCash ? "—" : fmtPct(full.maxDrawdown, 1)}
          sub={full.observations > 0 ? `${fmtNumber(full.observations, 0)} daily observations` : isCash ? "Cash has no market risk" : "No usable history"}
        />
      </Box>

      {isCash ? (
        <Alert severity="info" variant="outlined" sx={{ mt: 1.5, borderRadius: 1.25 }}>
          Cash is assumed to hold a constant local value in the portfolio base currency with a 0% return. There is no price history, volatility or drawdown
          to chart.
        </Alert>
      ) : growth ? (
        <Box sx={{ mt: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.25, bgcolor: "background.paper", p: 1.25 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Growth of {fmtMoney(10000, currency)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {full.startDate ? `${fmtDate(full.startDate)} → ${fmtDate(full.endDate)}` : ""} · shaded area is the applied lookback window
            </Typography>
          </Stack>
          <EChart option={growth} height={250} aria-label={`${data.symbol} growth of 10,000 over full history`} />
        </Box>
      ) : (
        <Alert severity="info" variant="outlined" sx={{ mt: 1.5, borderRadius: 1.25 }}>
          Not enough usable price and FX history is available to draw a growth chart for this position.
        </Alert>
      )}

      {!isCash ? (
        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(0, 1fr)" }, mt: 1.5 }}>
          <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, bgcolor: "background.paper", p: 1.5 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Yearly statistics
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
              Calendar-year returns; the first and last partial years cover only the available history.
            </Typography>
            {yearly ? (
              <>
                <EChart option={yearly} height={180} aria-label={`${data.symbol} calendar-year returns`} />
                <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(2, minmax(0,1fr))" }, mt: 1 }}>
                  <StatBlock label="Average year" value={data.yearly.totalYears > 0 ? fmtPct(data.yearly.average, 2, true) : "—"} sub={`${data.yearly.totalYears} calendar years`} />
                  <StatBlock
                    label="Positive years"
                    value={data.yearly.totalYears > 0 ? fmtPct(data.yearly.positiveYearShare, 0) : "—"}
                    sub={`${data.yearly.positiveYears} of ${data.yearly.totalYears} years`}
                  />
                  <StatBlock
                    label="Best year"
                    value={data.yearly.totalYears > 0 ? fmtPct(data.yearly.bestYearReturn, 2, true) : "—"}
                    sub={data.yearly.totalYears > 0 ? String(data.yearly.bestYear) : "—"}
                  />
                  <StatBlock
                    label="Worst year"
                    value={data.yearly.totalYears > 0 ? fmtPct(data.yearly.worstYearReturn, 2, true) : "—"}
                    sub={data.yearly.totalYears > 0 ? String(data.yearly.worstYear) : "—"}
                  />
                </Box>
              </>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No complete calendar-year returns are available yet.
              </Typography>
            )}
          </Box>

          <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, bgcolor: "background.paper", p: 1.5 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Monthly statistics
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
              Distribution of {data.monthly.totalMonths} monthly total returns in {currency}
              {data.monthly.totalMonths > 0 ? ` · ${fmtMonth(data.monthly.startMonth)} → ${fmtMonth(data.monthly.endMonth)}` : ""}.
            </Typography>
            {data.monthly.totalMonths > 0 ? (
              <>
                {monthlyHist ? <EChart option={monthlyHist} height={180} aria-label={`${data.symbol} monthly return distribution`} /> : null}
                <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, minmax(0,1fr))" }, mt: 1 }}>
                  <StatBlock label="Average month" value={fmtPct(data.monthly.average, 2, true)} sub={`${data.monthly.totalMonths} monthly returns`} />
                  <StatBlock label="Best month" value={fmtPct(data.monthly.bestMonth, 2, true)} sub={fmtMonth(data.monthly.bestMonthLabel)} />
                  <StatBlock label="Worst month" value={fmtPct(data.monthly.worstMonth, 2, true)} sub={fmtMonth(data.monthly.worstMonthLabel)} />
                  <StatBlock label="Positive months" value={fmtPct(data.monthly.positiveMonthShare, 0)} sub={`${data.monthly.positiveMonths} of ${data.monthly.totalMonths} months`} />
                  <StatBlock label="Volatility" value={fmtPct(data.monthly.volatility, 1)} sub="Annualised from monthly returns" />
                  <StatBlock label="Monthly returns" value={fmtNumber(data.monthly.totalMonths, 0)} sub="Month-end observations" />
                </Box>
              </>
            ) : (
              <Typography variant="body2" color="text.secondary">
                At least two month-end observations are needed for monthly statistics.
              </Typography>
            )}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}
