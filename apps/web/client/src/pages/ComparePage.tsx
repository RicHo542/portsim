import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import CompareArrowsRoundedIcon from "@mui/icons-material/CompareArrowsRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import { comparePortfolios, fetchPortfolios } from "../api";
import type { ProjectionWindowMode } from "../types";
import { CURRENCIES, RANGE_OPTIONS, SCHEDULE_LABELS } from "../format";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorPanel } from "../components/Feedback";
import CompareView from "./compare/CompareView";
import WhatIfDialog from "./compare/WhatIfDialog";
import { whatIfTotal, type WhatIfState } from "./compare/compareModel";

export default function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const portfoliosQuery = useQuery({ queryKey: ["portfolios"], queryFn: fetchPortfolios });

  const initialIds = useMemo(
    () =>
      (searchParams.get("ids") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4),
    // Only read the URL on first mount; selection changes update the URL below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [selected, setSelected] = useState<string[]>(initialIds);
  const [range, setRange] = useState("5Y");
  const [initialCapital, setInitialCapital] = useState("10000");
  const [baseCurrency, setBaseCurrency] = useState<string>("AUTO");
  const [mode, setMode] = useState<"buy_and_hold" | "rebalanced">("buy_and_hold");
  const [schedule, setSchedule] = useState("annual");
  const [projectionOn, setProjectionOn] = useState(true);
  const [monthly, setMonthly] = useState("300");
  const [targetAmount, setTargetAmount] = useState("500000");
  const [years, setYears] = useState("25");
  const [lookback, setLookback] = useState("0");
  const [windowMode, setWindowMode] = useState<ProjectionWindowMode>("common");
  const [baselineId, setBaselineId] = useState("");
  const [whatIf, setWhatIf] = useState<WhatIfState | null>(null);
  const [whatIfOpen, setWhatIfOpen] = useState(false);

  useEffect(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (selected.length) next.set("ids", selected.join(","));
      else next.delete("ids");
      return next;
    }, { replace: true });
  }, [selected, setSearchParams]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const portfolios = portfoliosQuery.data?.items ?? [];
  const validSelected = selected.filter((id) => portfolios.some((p) => p.id === id));
  const missingSelected = selected.filter((id) => !portfolios.some((p) => p.id === id));

  const initialNum = Number(initialCapital);
  const monthlyNum = Number(monthly);
  const targetNum = Number(targetAmount);
  const yearsNum = Math.round(Number(years));
  const lookbackNum = Number(lookback);
  const projectionValid =
    !projectionOn ||
    (Number.isFinite(monthlyNum) && monthlyNum >= 0 && Number.isFinite(targetNum) && targetNum >= 0 && Number.isInteger(yearsNum) && yearsNum >= 1 && yearsNum <= 80);
  const capitalValid = Number.isFinite(initialNum) && initialNum > 0;
  const enabled = portfoliosQuery.isSuccess && validSelected.length >= 2 && capitalValid && projectionValid;

  const whatIfRequest = useMemo(
    () =>
      whatIf
        ? {
            basePortfolioId: whatIf.basePortfolioId,
            name: whatIf.name.trim(),
            holdings: whatIf.rows
              .map((r) => ({ instrumentId: r.instrument.id, weight: (Number(r.weight) || 0) / 100 }))
              .filter((h) => Number.isFinite(h.weight) && h.weight > 0),
          }
        : undefined,
    [whatIf],
  );

  const request = useMemo(
    () => ({
      portfolioIds: validSelected,
      range,
      initialCapital: Number.isFinite(initialNum) && initialNum > 0 ? initialNum : 10000,
      baseCurrency: baseCurrency === "AUTO" ? undefined : baseCurrency,
      mode,
      schedule: mode === "rebalanced" ? schedule : undefined,
      projection: projectionOn
        ? {
            monthlyContribution: Number.isFinite(monthlyNum) ? monthlyNum : 0,
            targetAmount: Number.isFinite(targetNum) ? targetNum : 0,
            years: Number.isInteger(yearsNum) && yearsNum >= 1 && yearsNum <= 80 ? yearsNum : 25,
            lookbackYears: [0, 3, 5, 10].includes(lookbackNum) ? lookbackNum : 0,
            windowMode,
          }
        : undefined,
      whatIf: whatIfRequest,
    }),
    [validSelected, range, initialNum, baseCurrency, mode, schedule, projectionOn, monthlyNum, targetNum, yearsNum, lookbackNum, windowMode, whatIfRequest],
  );
  const requestKey = JSON.stringify(request);

  const query = useQuery({
    queryKey: ["compare", requestKey],
    queryFn: () => comparePortfolios(request),
    enabled,
    retry: false,
    placeholderData: (prev) => prev,
  });

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Decision support"
        title="Compare portfolios"
        subtitle="Put two to four saved portfolios on the same starting capital, time window and currency — then compare returns, risk, allocations and savings projections."
      />

      <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5, mb: 2.5 }}>
        <Stack spacing={2.25}>
          <Box>
            <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
              1 · Pick portfolios
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, mb: 1.25 }}>
              Choose 2–4 saved portfolios. {selected.length} selected.
            </Typography>
            {portfoliosQuery.isLoading ? (
              <Stack direction="row" spacing={1}>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} variant="rounded" width={150} height={36} sx={{ borderRadius: 1 }} />
                ))}
              </Stack>
            ) : portfoliosQuery.isError ? (
              <ErrorPanel title="Could not load portfolios" error={portfoliosQuery.error} onRetry={() => portfoliosQuery.refetch()} />
            ) : portfolios.length === 0 ? (
              <EmptyState
                title="No saved portfolios yet"
                description="Create at least two portfolios first, then return here to compare them."
                action={
                  <Button component={RouterLink} to="/portfolios" variant="contained">
                    Go to portfolios
                  </Button>
                }
              />
            ) : (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {portfolios.map((p) => {
                  const isSelected = selected.includes(p.id);
                  return (
                    <Chip
                      key={p.id}
                      label={p.name}
                      onClick={() => toggle(p.id)}
                      onDelete={isSelected ? () => toggle(p.id) : undefined}
                      color={isSelected ? "primary" : "default"}
                      variant={isSelected ? "filled" : "outlined"}
                      disabled={!isSelected && selected.length >= 4}
                      icon={isSelected ? <CompareArrowsRoundedIcon /> : undefined}
                      sx={{ height: 36, px: 1, fontSize: "0.86rem", "& .MuiChip-icon": { color: "inherit" } }}
                    />
                  );
                })}
              </Stack>
            )}
            {missingSelected.length > 0 ? (
              <Typography variant="caption" color="warning.main" sx={{ display: "block", mt: 1 }}>
                {missingSelected.length} selected portfolio{missingSelected.length === 1 ? " is" : "s are"} no longer available and will be ignored.
              </Typography>
            ) : null}
          </Box>

          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" } }}>
            <TextField select label="Common timeframe" value={range} onChange={(e) => setRange(e.target.value)} fullWidth>
              {RANGE_OPTIONS.map((r) => (
                <MenuItem key={r} value={r}>
                  {r === "MAX" ? "Max common history" : r}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Start capital"
              type="number"
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              error={!capitalValid}
              helperText={!capitalValid ? "Must be above zero" : "Applied to every portfolio"}
              fullWidth
            />
            <TextField select label="Comparison currency" value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)} helperText="Auto = first selected portfolio's base" fullWidth>
              <MenuItem value="AUTO">Auto ({portfolios.find((p) => p.id === selected[0])?.baseCurrency ?? "first"})</MenuItem>
              {CURRENCIES.map((c) => (
                <MenuItem key={c} value={c}>
                  {c}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Rebalancing assumption" value={mode === "buy_and_hold" ? "bh" : schedule} onChange={(e) => {
              if (e.target.value === "bh") setMode("buy_and_hold");
              else {
                setMode("rebalanced");
                setSchedule(e.target.value);
              }
            }} helperText="Buy & hold lets weights drift" fullWidth>
              <MenuItem value="bh">Buy &amp; hold</MenuItem>
              {Object.entries(SCHEDULE_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  Rebalanced {label.toLowerCase()}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Box sx={{ pt: 0.5, borderTop: "1px solid", borderColor: "divider" }}>
            <FormControlLabel
              control={<Switch checked={projectionOn} onChange={(e) => setProjectionOn(e.target.checked)} />}
              label={<Typography sx={{ fontWeight: 650 }}>Include savings projection in comparison</Typography>}
              sx={{ mt: 0.5 }}
            />
            {projectionOn ? (
              <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(5, minmax(0, 1fr))" }, mt: 1 }}>
                <TextField label="Monthly contribution" type="number" value={monthly} onChange={(e) => setMonthly(e.target.value)} fullWidth />
                <TextField label="Target amount" type="number" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} fullWidth />
                <TextField label="Years" type="number" value={years} onChange={(e) => setYears(e.target.value)} error={!Number.isInteger(yearsNum) || yearsNum < 1 || yearsNum > 80} helperText="Whole years, 1–80" fullWidth />
                <TextField
                  select
                  label="Growth lookback"
                  value={lookback}
                  onChange={(e) => setLookback(e.target.value)}
                  helperText="Applies to every portfolio; max uses its longest common history"
                  fullWidth
                >
                  <MenuItem value="3">3 years</MenuItem>
                  <MenuItem value="5">5 years</MenuItem>
                  <MenuItem value="10">10 years</MenuItem>
                  <MenuItem value="0">Max available</MenuItem>
                </TextField>
                <TextField
                  select
                  label="History window"
                  value={windowMode}
                  onChange={(e) => setWindowMode(e.target.value as ProjectionWindowMode)}
                  helperText="Common dates, or each fund's own history"
                  fullWidth
                >
                  <MenuItem value="common">Common window</MenuItem>
                  <MenuItem value="per_holding">Per-holding history</MenuItem>
                </TextField>
              </Box>
            ) : null}
            {!projectionValid ? (
              <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 1.25 }}>
                Projection inputs need a non-negative contribution and target, and a whole duration from 1 to 80 years.
              </Alert>
            ) : null}
          </Box>

          <Box sx={{ pt: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ xs: "flex-start", sm: "center" }} flexWrap="wrap" useFlexGap>
              <Button
                variant="outlined"
                size="small"
                startIcon={whatIf ? <TuneRoundedIcon /> : <AddRoundedIcon />}
                onClick={() => setWhatIfOpen(true)}
                disabled={portfolios.length === 0}
              >
                {whatIf ? "Edit what-if copy" : "Add what-if copy"}
              </Button>
              {whatIf ? (
                <Chip
                  label={`${whatIf.name} · not saved`}
                  color="warning"
                  variant="outlined"
                  onDelete={() => {
                    setWhatIf(null);
                    if (baselineId === "what-if") setBaselineId("");
                  }}
                />
              ) : null}
              <Typography variant="caption" color="text.secondary">
                A what-if copy compares a temporary variation alongside the saved portfolios without changing the original.
              </Typography>
            </Stack>
          </Box>
        </Stack>
      </Paper>

      {selected.length < 2 ? (
        <EmptyState
          icon={<CompareArrowsRoundedIcon />}
          title="Select at least two portfolios"
          description="Pick two to four chips above. The comparison updates automatically and can be shared via the URL."
          action={
            <Button component={RouterLink} to="/portfolios" variant="outlined">
              Manage portfolios
            </Button>
          }
        />
      ) : null}

      {selected.length >= 2 && !projectionValid ? (
        <Alert severity="info" sx={{ borderRadius: 1.25, mb: 2.5 }}>
          Fix the projection inputs to run the comparison, or switch the projection off.
        </Alert>
      ) : null}

      {selected.length >= 2 && enabled && query.isLoading && !query.data ? (
        <Stack spacing={2.5}>
          <Skeleton variant="rounded" height={440} sx={{ borderRadius: 1.5 }} />
          <Skeleton variant="rounded" height={360} sx={{ borderRadius: 1.5 }} />
        </Stack>
      ) : null}

      {query.isError ? <ErrorPanel title="Comparison failed" error={query.error} onRetry={() => query.refetch()} /> : null}

      {query.data && selected.length >= 2 ? (
        <>
          {query.isFetching ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "right", mb: 1 }}>
              Updating comparison…
            </Typography>
          ) : null}
          <CompareView
            data={query.data}
            baselineId={baselineId}
            onBaselineChange={setBaselineId}
            lookbackYears={[0, 3, 5, 10].includes(lookbackNum) ? lookbackNum : 0}
            windowMode={windowMode}
            onUseMaxLookback={() => setLookback("0")}
            onUsePerHolding={() => setWindowMode("per_holding")}
          />
        </>
      ) : null}

      <WhatIfDialog
        open={whatIfOpen}
        initialState={whatIf}
        portfolios={portfolios}
        selectedIds={validSelected}
        onClose={() => setWhatIfOpen(false)}
        onApply={(state) => {
          setWhatIf(state);
          setWhatIfOpen(false);
        }}
      />
    </Box>
  );
}
