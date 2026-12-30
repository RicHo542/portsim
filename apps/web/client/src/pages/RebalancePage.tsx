import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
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
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import UndoRoundedIcon from "@mui/icons-material/UndoRounded";
import { fetchPolicy, fetchRebalanceCheck, listInstruments, savePolicy, simulateRebalance } from "../api";
import type {
  ExposureConstraint,
  Instrument,
  RebalancePolicy,
  TargetWeight,
} from "../types";
import {
  currencySymbol,
  fmtMoney,
  fmtPct,
  fmtWeightPct,
  DIMENSION_LABELS,
  SCHEDULE_LABELS,
} from "../format";
import { amountsFromWeights, deriveAmounts, type AllocationInputMode } from "../allocation";
import AllocationModeToggle from "../components/AllocationModeToggle";
import { usePortfolioOutlet } from "./PortfolioLayout";
import { useUnsavedChangesWarning } from "../hooks/useUnsavedChangesWarning";
import InstrumentPicker from "../components/InstrumentPicker";
import { ErrorPanel } from "../components/Feedback";
import CheckSection from "./rebalance/CheckSection";
import GuardrailList from "./rebalance/GuardrailList";
import SimulationView from "./rebalance/SimulationView";
import {
  buildDraft,
  fmtDriftPp,
  guardrailChipColor,
  policyErrors,
  rowsWithDerivedWeights,
  targetSum,
  toPayload,
  DIMENSIONS,
  type ConstraintDraft,
  type Dimension,
  type PolicyDraft,
  type TargetRow,
} from "./rebalance/rebalanceDraft";

export default function RebalancePage() {
  const { portfolio } = usePortfolioOutlet();
  const queryClient = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const newKey = useRef(1);
  const [draft, setDraft] = useState<PolicyDraft | null>(null);
  const [checkValue, setCheckValue] = useState(() => String(portfolio.initialCapital > 0 ? portfolio.initialCapital : 10000));
  const [simFrom, setSimFrom] = useState("");
  const [simTo, setSimTo] = useState("");
  const [simReq, setSimReq] = useState<{ from?: string; to?: string }>({});
  const [mode, setMode] = useState<AllocationInputMode>("weights");
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    // Keep the trade-sizing value in sync with the portfolio's initial capital setting.
    setCheckValue(String(portfolio.initialCapital > 0 ? portfolio.initialCapital : 10000));
  }, [portfolio.id, portfolio.initialCapital]);

  useEffect(() => {
    setSimFrom("");
    setSimTo("");
    setSimReq({});
    setMode("weights");
    setAmounts({});
  }, [portfolio.id]);

  const catalogueQuery = useQuery({
    queryKey: ["instruments", "local", "all"],
    queryFn: () => listInstruments("", true),
    staleTime: 60_000,
  });
  const policyQuery = useQuery({
    queryKey: ["policy", portfolio.id, portfolio.revision],
    queryFn: () => fetchPolicy(portfolio.id),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const instrumentsById = useMemo(() => {
    const map = new Map<string, Instrument>();
    for (const inItem of catalogueQuery.data?.items ?? []) map.set(inItem.id, inItem);
    for (const h of portfolio.holdings) map.set(h.instrument.id, h.instrument);
    return map;
  }, [catalogueQuery.data, portfolio.holdings]);

  const savedDraft = useMemo(() => {
    if (!policyQuery.data) return null;
    return buildDraft(policyQuery.data, portfolio.holdings, instrumentsById);
  }, [policyQuery.data, portfolio.holdings, instrumentsById]);

  const catalogueReady = catalogueQuery.isSuccess;
  useEffect(() => {
    if (policyQuery.data && catalogueReady) {
      setDraft(buildDraft(policyQuery.data, portfolio.holdings, instrumentsById));
    }
    // Intentionally re-initialise only when a saved policy arrives or the portfolio revision changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policyQuery.dataUpdatedAt, portfolio.id, portfolio.revision, catalogueReady]);

  const dirty = Boolean(draft && savedDraft && JSON.stringify(draft) !== JSON.stringify(savedDraft));
  const unsavedDialog = useUnsavedChangesWarning(
    dirty,
    "Your unsaved target allocation or policy changes will be lost if you leave this page.",
  );
  const referenceValue = Number(checkValue) > 0 ? Number(checkValue) : portfolio.initialCapital > 0 ? portfolio.initialCapital : 10000;
  const cleanAmounts = draft
    ? amountsFromWeights(
        draft.rows.map((r) => ({ id: r.instrument.id, weightPct: Number(r.weight) || 0 })),
        referenceValue,
      )
    : {};
  // Clean state (after load, save or revert) derives money inputs from the
  // target weights and the current portfolio value; while editing, raw typed
  // amounts stay local so the field never jumps during normalisation.
  const effectiveAmounts = draft && mode === "amounts" && !dirty ? cleanAmounts : amounts;
  const basePolicyErrors = draft ? policyErrors(draft) : [];
  const amountDerivation =
    draft && mode === "amounts"
      ? deriveAmounts(
          draft.rows.map((r) => ({ id: r.instrument.id })),
          effectiveAmounts,
        )
      : null;
  const amountErrors: string[] = [];
  if (amountDerivation && draft) {
    if (amountDerivation.invalid) {
      amountErrors.push("Target amounts must be valid numbers that are zero or positive.");
    } else if (draft.rows.length > 0 && amountDerivation.totalIsZero) {
      amountErrors.push("Enter at least one target amount above zero.");
    }
  }
  const errors = !draft
    ? []
    : mode === "amounts"
      ? [
          ...basePolicyErrors.filter(
            (e) =>
              !(
                draft.rows.length > 0 &&
                (e.includes("Target weights total") || e.includes("At least one target weight must be above zero"))
              ),
          ),
          ...amountErrors,
        ]
      : basePolicyErrors;
  const updateDraft = (fn: (d: PolicyDraft) => PolicyDraft) => setDraft((prev) => (prev ? fn(prev) : prev));

  const switchMode = (next: AllocationInputMode) => {
    if (next === mode) return;
    if (next === "amounts" && draft) {
      setAmounts(
        amountsFromWeights(
          draft.rows.map((r) => ({ id: r.instrument.id, weightPct: Number(r.weight) || 0 })),
          referenceValue,
        ),
      );
    }
    setMode(next);
  };

  const setTargetAmount = (instrumentId: string, value: string) => {
    const nextAmounts = { ...effectiveAmounts, [instrumentId]: value };
    setAmounts(nextAmounts);
    updateDraft((d) => ({ ...d, rows: rowsWithDerivedWeights(d.rows, nextAmounts) }));
  };

  const removeTargetRow = (instrumentId: string) => {
    if (mode === "amounts") {
      const nextAmounts = { ...effectiveAmounts };
      delete nextAmounts[instrumentId];
      setAmounts(nextAmounts);
      updateDraft((d) => ({
        ...d,
        rows: rowsWithDerivedWeights(
          d.rows.filter((r) => r.instrument.id !== instrumentId),
          nextAmounts,
        ),
      }));
      return;
    }
    updateDraft((d) => ({ ...d, rows: d.rows.filter((r) => r.instrument.id !== instrumentId) }));
  };

  const saveMutation = useMutation({
    mutationFn: (payload: RebalancePolicy) => savePolicy(portfolio.id, payload),
    onSuccess: (saved) => {
      queryClient.setQueryData(["policy", portfolio.id, portfolio.revision], saved);
      void queryClient.invalidateQueries({ queryKey: ["rebalance-check", portfolio.id] });
      void queryClient.invalidateQueries({ queryKey: ["simulation", portfolio.id] });
      void queryClient.invalidateQueries({ queryKey: ["exposure", portfolio.id] });
    },
  });

  const deferredValue = useDeferredValue(checkValue);
  const numericValue = Number(deferredValue);
  const checkQuery = useQuery({
    queryKey: ["rebalance-check", portfolio.id, portfolio.revision, numericValue],
    queryFn: () => fetchRebalanceCheck(portfolio.id, numericValue),
    enabled: Number.isFinite(numericValue) && numericValue > 0,
    retry: false,
    placeholderData: (prev) => prev,
  });

  const simQuery = useQuery({
    queryKey: ["simulation", portfolio.id, portfolio.revision, policyQuery.dataUpdatedAt, simReq.from, simReq.to],
    queryFn: () => simulateRebalance(portfolio.id, simReq),
    enabled: policyQuery.isSuccess && catalogueReady,
    retry: false,
    placeholderData: (prev) => prev,
  });

  const handleAddTarget = (instrument: Instrument) => {
    queryClient.setQueryData<{ items: Instrument[] }>(["instruments", "local", "all"], (old) => {
      if (!old || old.items.some((i) => i.id === instrument.id)) return old;
      return { items: [...old.items, instrument] };
    });
    if (mode === "amounts") {
      const nextAmounts = { ...effectiveAmounts, [instrument.id]: "" };
      setAmounts(nextAmounts);
      updateDraft((d) => {
        if (d.rows.some((r) => r.instrument.id === instrument.id)) return d;
        const rows = [...d.rows, { instrument, weight: "0", isCurrent: false, canRemove: true }];
        return { ...d, rows: rowsWithDerivedWeights(rows, nextAmounts) };
      });
      setPickerOpen(false);
      return;
    }
    updateDraft((d) => {
      if (d.rows.some((r) => r.instrument.id === instrument.id)) return d;
      const remaining = 100 - targetSum(d);
      let rows = d.rows;
      let weight = remaining > 0.0001 ? String(Number(remaining.toFixed(2))) : "0";
      // If the only allocated target is cash, a newly added asset takes over
      // its target weight so the user can start adjusting from 100%.
      const nonZero = rows.filter((r) => (Number(r.weight) || 0) > 0.0001);
      if (remaining <= 0.0001 && instrument.kind !== "cash" && nonZero.length === 1 && nonZero[0].instrument.kind === "cash") {
        weight = nonZero[0].weight;
        rows = rows.map((r) => (r.instrument.id === nonZero[0].instrument.id ? { ...r, weight: "0" } : r));
      }
      return {
        ...d,
        rows: [...rows, { instrument, weight, isCurrent: false, canRemove: true }],
      };
    });
    setPickerOpen(false);
  };

  if (policyQuery.isLoading || catalogueQuery.isLoading || !draft || !savedDraft) {
    if (policyQuery.isError) return <ErrorPanel title="Could not load the rebalancing policy" error={policyQuery.error} onRetry={() => policyQuery.refetch()} />;
    return (
      <Stack spacing={2.5}>
        <Skeleton variant="rounded" height={420} sx={{ borderRadius: 1.5 }} />
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: 1.5 }} />
      </Stack>
    );
  }
  if (policyQuery.isError) return <ErrorPanel title="Could not load the rebalancing policy" error={policyQuery.error} onRetry={() => policyQuery.refetch()} />;

  const currency = portfolio.baseCurrency;
  const sum = targetSum(draft);
  const sumOk = Math.abs(sum - 100) <= 0.02;
  const amountTotal = amountDerivation?.total ?? 0;
  const amountOk = Boolean(amountDerivation && !amountDerivation.invalid && amountTotal > 0);
  const cashIds = new Set((catalogueQuery.data?.items ?? []).filter((i) => i.kind === "cash" && i.currency !== portfolio.baseCurrency).map((i) => i.id));
  const excludedIds = [...draft.rows.map((r) => r.instrument.id), ...cashIds];

  const save = () => {
    if (errors.length > 0 || !dirty) return;
    saveMutation.mutate(toPayload(portfolio.id, draft));
  };

  return (
    <Stack spacing={2.5}>
      <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
        <Stack spacing={2.25}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={1.5}
            justifyContent="space-between"
            alignItems={{ xs: "flex-start", md: "center" }}
          >
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="h6" component="h2">
                  Target allocation &amp; rebalancing policy
                </Typography>
                {dirty ? <Chip label="Unsaved changes" size="small" color="warning" /> : <Chip label="Saved" size="small" variant="outlined" />}
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 820 }}>
                Set the mix you want to hold. The saved portfolio is checked against it; scheduled reviews use your band to decide when trading is needed.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
              <Button
                size="small"
                startIcon={<UndoRoundedIcon />}
                disabled={!dirty || saveMutation.isPending}
                onClick={() => {
                  setDraft(buildDraft(policyQuery.data!, portfolio.holdings, instrumentsById));
                  saveMutation.reset();
                }}
              >
                Revert
              </Button>
              <Button size="small" variant="contained" startIcon={<SaveRoundedIcon />} disabled={!dirty || errors.length > 0 || saveMutation.isPending} onClick={save}>
                {saveMutation.isPending ? "Saving…" : "Save policy"}
              </Button>
            </Stack>
          </Stack>

          {saveMutation.isError ? (
            <Alert severity="error" sx={{ borderRadius: 1.25 }}>
              {saveMutation.error instanceof Error ? saveMutation.error.message : "Could not save the rebalancing policy."}
            </Alert>
          ) : null}
          {saveMutation.isSuccess && !dirty ? <Alert severity="success" sx={{ borderRadius: 1.25 }}>Rebalancing policy saved. The check and simulation have been refreshed.</Alert> : null}
          {dirty && errors.length > 0 ? (
            <Alert severity="warning" sx={{ borderRadius: 1.25 }}>
              <Stack component="ul" spacing={0.25} sx={{ m: 0, pl: 2.2 }}>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </Stack>
            </Alert>
          ) : null}
          {dirty ? (
            <Alert severity="info" sx={{ borderRadius: 1.25 }}>
              The current check and simulation below use the saved policy. Save your edits to refresh them.
            </Alert>
          ) : null}

          <Box
            sx={{
              p: { xs: 1.5, md: 2 },
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1.25,
              bgcolor: "rgba(247,250,249,0.6)",
            }}
          >
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1.25 }}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                Review rules
              </Typography>
              <Tooltip title="Review rules define when the portfolio is checked and when drift is large enough to trade. On each scheduled review date, any holding outside its band triggers a rebalance; between reviews the portfolio is left alone. Minimum trade flags trades that are too small, and cost (bps) estimates trading costs.">
                <InfoOutlinedIcon
                  aria-label="Review rules explanation"
                  sx={{ fontSize: 17, color: "text.secondary", cursor: "help" }}
                />
              </Tooltip>
            </Stack>
            <Stack spacing={1.5}>
              <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" } }}>
                <TextField
                  select
                  label="Review schedule"
                  value={draft.schedule}
                  onChange={(e) => updateDraft((d) => ({ ...d, schedule: e.target.value as PolicyDraft["schedule"] }))}
                  helperText="Calendar period ends; trading happens on the next common trading day."
                  fullWidth
                >
                  {Object.entries(SCHEDULE_LABELS).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  label="Drift band type"
                  value={draft.bandType}
                  onChange={(e) => updateDraft((d) => ({ ...d, bandType: e.target.value as PolicyDraft["bandType"] }))}
                  fullWidth
                >
                  <MenuItem value="absolute">Absolute (% points)</MenuItem>
                  <MenuItem value="relative">Relative (% of target)</MenuItem>
                </TextField>
                <TextField
                  label={draft.bandType === "absolute" ? "Band (pp)" : "Band (% of target)"}
                  type="number"
                  value={draft.bandValue}
                  onChange={(e) => updateDraft((d) => ({ ...d, bandValue: e.target.value }))}
                  helperText={draft.bandType === "absolute" ? "Breach when weight is more than this many pp away." : "Breach when weight is more than this % away from its target."}
                  fullWidth
                />
              </Box>
              <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
                <TextField
                  label={`Minimum trade (${currency})`}
                  type="number"
                  value={draft.minTrade}
                  onChange={(e) => updateDraft((d) => ({ ...d, minTrade: e.target.value }))}
                  helperText="Smaller trades are flagged, not dropped."
                  fullWidth
                />
                <TextField
                  label="Cost estimate (bps)"
                  type="number"
                  value={draft.costBps}
                  onChange={(e) => updateDraft((d) => ({ ...d, costBps: e.target.value }))}
                  helperText="Applied to traded value in the estimate."
                  fullWidth
                />
              </Box>
            </Stack>
          </Box>

            <Box>
              <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
                <Box>
                  <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                    {mode === "amounts" ? "Target amounts" : "Target weights"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {mode === "amounts"
                      ? `Enter target amounts in ${currency}; shares derive from their total and scale to the portfolio value in the trade preview.`
                      : "Current = saved portfolio allocation. A target of 0 means exit the position at the next rebalance."}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
                  <AllocationModeToggle value={mode} onChange={switchMode} ariaLabel="Target allocation input mode" />
                  {mode === "amounts" ? (
                    <Chip
                      label={`Total ${fmtMoney(amountTotal, currency, 2)}`}
                      size="small"
                      color={amountOk ? "success" : "warning"}
                      variant={amountOk ? "outlined" : "filled"}
                    />
                  ) : (
                    <Chip
                      label={`Targets ${Number.isFinite(sum) ? Number(sum.toFixed(2)) : 0}%`}
                      size="small"
                      color={sumOk ? "success" : "warning"}
                      variant={sumOk ? "outlined" : "filled"}
                    />
                  )}
                </Stack>
              </Stack>
              <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
                <Table size="small" sx={{ minWidth: mode === "amounts" ? 720 : 620 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Instrument</TableCell>
                      <TableCell align="right">Current</TableCell>
                      {mode === "amounts" ? (
                        <>
                          <TableCell align="right" sx={{ width: 156 }}>
                            Target amount
                          </TableCell>
                          <TableCell align="right" sx={{ width: 96 }}>
                            Target %
                          </TableCell>
                        </>
                      ) : (
                        <TableCell align="right" sx={{ width: 140 }}>
                          Target %
                        </TableCell>
                      )}
                      <TableCell align="right" sx={{ width: 104 }}>
                        Target delta
                      </TableCell>
                      <TableCell align="right" sx={{ width: 44 }} />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {draft.rows.map((row) => {
                      const current = portfolio.holdings.find((h) => h.instrument.id === row.instrument.id)?.weight ?? 0;
                      const target = (Number(row.weight) || 0) / 100;
                      const delta = target - current;
                      return (
                        <TableRow key={row.instrument.id} hover>
                          <TableCell>
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Box
                                sx={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 0.75,
                                  display: "grid",
                                  placeItems: "center",
                                  fontSize: "0.6rem",
                                  fontWeight: 800,
                                  flexShrink: 0,
                                  bgcolor: row.instrument.kind === "etf" ? "rgba(14,124,102,0.1)" : row.instrument.kind === "stock" ? "rgba(59,111,182,0.1)" : "rgba(18,41,46,0.07)",
                                  color: row.instrument.kind === "etf" ? "primary.main" : row.instrument.kind === "stock" ? "#3B6FB6" : "text.secondary",
                                }}
                              >
                                {row.instrument.kind === "etf" ? "ETF" : row.instrument.kind === "stock" ? "ST" : "CA"}
                              </Box>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography sx={{ fontWeight: 700, fontSize: "0.86rem", lineHeight: 1.25 }} noWrap>
                                  {row.instrument.name}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block", fontWeight: 600 }}>
                                  {row.instrument.symbol}
                                  {!row.isCurrent ? " · target only" : ""}
                                </Typography>
                              </Box>
                            </Stack>
                          </TableCell>
                          <TableCell align="right" className="tabular">
                            {row.isCurrent ? fmtWeightPct(current, 2) : "—"}
                          </TableCell>
                          {mode === "amounts" ? (
                            <>
                              <TableCell align="right">
                                <TextField
                                  value={effectiveAmounts[row.instrument.id] ?? ""}
                                  placeholder="0"
                                  onChange={(e) => setTargetAmount(row.instrument.id, e.target.value)}
                                  sx={{ width: 132, "& input": { textAlign: "right" } }}
                                  slotProps={{
                                    htmlInput: { inputMode: "decimal", "aria-label": `${row.instrument.symbol} target amount in ${currency}` },
                                    input: {
                                      startAdornment: (
                                        <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
                                          {currencySymbol(currency).trim()}
                                        </Typography>
                                      ),
                                    },
                                  }}
                                />
                              </TableCell>
                              <TableCell align="right" className="tabular">
                                <Typography component="span" sx={{ fontWeight: 650 }}>
                                  {amountOk ? fmtWeightPct(target, 2) : "—"}
                                </Typography>
                              </TableCell>
                            </>
                          ) : (
                            <TableCell align="right">
                              <TextField
                                value={row.weight}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  updateDraft((d) => ({ ...d, rows: d.rows.map((r) => (r.instrument.id === row.instrument.id ? { ...r, weight: value } : r)) }));
                                }}
                                sx={{ width: 104, "& input": { textAlign: "right" } }}
                                slotProps={{
                                  htmlInput: { inputMode: "decimal", "aria-label": `${row.instrument.symbol} target weight in percent` },
                                  input: { endAdornment: <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>%</Typography> },
                                }}
                              />
                            </TableCell>
                          )}
                          <TableCell
                            align="right"
                            className="tabular"
                            sx={{
                              color: Math.abs(delta) < 0.00005 ? "text.secondary" : delta > 0 ? "primary.main" : "error.main",
                              fontWeight: 650,
                            }}
                          >
                            {row.isCurrent ? fmtDriftPp(delta) : "new target"}
                          </TableCell>
                          <TableCell align="right">
                            {row.canRemove ? (
                              <Tooltip title="Remove target-only instrument">
                                <span>
                                  <Button
                                    size="small"
                                    color="inherit"
                                    aria-label={`Remove ${row.instrument.symbol} target`}
                                    onClick={() => removeTargetRow(row.instrument.id)}
                                    sx={{ minWidth: 0, px: 0.5 }}
                                  >
                                    <DeleteOutlineRoundedIcon fontSize="small" />
                                  </Button>
                                </span>
                              </Tooltip>
                            ) : (
                              <Tooltip title="Current holdings stay in the list with a target (0% exits the position).">
                                <span>
                                  <Button size="small" color="inherit" disabled sx={{ minWidth: 0, px: 0.5 }}>
                                    <DeleteOutlineRoundedIcon fontSize="small" />
                                  </Button>
                                </span>
                              </Tooltip>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
              <Stack direction="row" spacing={1} sx={{ mt: 1.25 }} flexWrap="wrap" useFlexGap>
                <Button variant="outlined" size="small" startIcon={<AddRoundedIcon />} onClick={() => setPickerOpen(true)}>
                  Add target instrument
                </Button>
                {mode === "weights" ? (
                  <Button
                    variant="text"
                    size="small"
                    disabled={draft.rows.length === 0}
                    onClick={() =>
                      updateDraft((d) => {
                        if (d.rows.length === 0) return d;
                        const weights = d.rows.map((r) => Number(r.weight) || 0);
                        const currentSum = weights.reduce((a, b) => a + b, 0);
                        if (currentSum <= 0) {
                          // With nothing allocated yet, start from an equal split.
                          const even = Number((100 / d.rows.length).toFixed(2));
                          const last = Number((100 - even * (d.rows.length - 1)).toFixed(2));
                          return { ...d, rows: d.rows.map((r, i) => ({ ...r, weight: String(i === d.rows.length - 1 ? last : even) })) };
                        }
                        const rounded = weights.map((w) => Number(((w / currentSum) * 100).toFixed(2)));
                        const diff = Number((100 - rounded.reduce((a, b) => a + b, 0)).toFixed(2));
                        const idx = weights.reduce((best, w, i) => (w > weights[best] ? i : best), 0);
                        rounded[idx] = Number((rounded[idx] + diff).toFixed(2));
                        return { ...d, rows: d.rows.map((r, i) => ({ ...r, weight: String(rounded[i]) })) };
                      })
                    }
                  >
                    Normalize targets to 100%
                  </Button>
                ) : null}
              </Stack>
            </Box>

          <Box>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
              <Box>
                <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                  Exposure guardrails
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Optional limits on look-through region, country, sector or company exposure. Labels must match the Exposure page (case-insensitive), e.g.
                  “United States”, “Europe”, “Technology”, “Apple”.
                </Typography>
              </Box>
              <Button
                variant="outlined"
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={() =>
                  updateDraft((d) => ({
                    ...d,
                    constraints: [...d.constraints, { key: `new-${newKey.current++}`, dimension: "country", label: "", min: "", max: "" }],
                  }))
                }
                sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
              >
                Add constraint
              </Button>
            </Stack>
            {draft.constraints.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 1.5 }}>
                No guardrails yet. Add one to check whether the target mix — and the current portfolio — stay inside your limits.
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {draft.constraints.map((c) => (
                  <Box
                    key={c.key}
                    sx={{
                      display: "grid",
                      gap: 1.25,
                      alignItems: "start",
                      gridTemplateColumns: { xs: "1fr 1fr", md: "150px minmax(160px, 1.6fr) minmax(110px, 0.7fr) minmax(110px, 0.7fr) 40px" },
                      p: 1.25,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 1.25,
                    }}
                  >
                    <TextField
                      select
                      label="Dimension"
                      value={c.dimension}
                      onChange={(e) => updateDraft((d) => ({ ...d, constraints: d.constraints.map((x) => (x.key === c.key ? { ...x, dimension: e.target.value as Dimension } : x)) }))}
                      sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}
                      fullWidth
                    >
                      {DIMENSIONS.map((dim) => (
                        <MenuItem key={dim} value={dim}>
                          {DIMENSION_LABELS[dim]}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      label="Label"
                      placeholder="e.g. United States"
                      value={c.label}
                      onChange={(e) => updateDraft((d) => ({ ...d, constraints: d.constraints.map((x) => (x.key === c.key ? { ...x, label: e.target.value } : x)) }))}
                      sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}
                      fullWidth
                    />
                    <TextField
                      label="Min %"
                      type="number"
                      placeholder="none"
                      value={c.min}
                      onChange={(e) => updateDraft((d) => ({ ...d, constraints: d.constraints.map((x) => (x.key === c.key ? { ...x, min: e.target.value } : x)) }))}
                      fullWidth
                    />
                    <TextField
                      label="Max %"
                      type="number"
                      placeholder="none"
                      value={c.max}
                      onChange={(e) => updateDraft((d) => ({ ...d, constraints: d.constraints.map((x) => (x.key === c.key ? { ...x, max: e.target.value } : x)) }))}
                      fullWidth
                    />
                    <Tooltip title="Remove constraint">
                      <span style={{ justifySelf: "end" }}>
                        <Button
                          color="inherit"
                          aria-label="Remove exposure constraint"
                          onClick={() => updateDraft((d) => ({ ...d, constraints: d.constraints.filter((x) => x.key !== c.key) }))}
                          sx={{ minWidth: 0, px: 0.5 }}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </Button>
                      </span>
                    </Tooltip>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </Stack>
      </Paper>

      <CheckSection
        check={checkQuery.data}
        loading={checkQuery.isLoading}
        error={checkQuery.error}
        onRetry={() => checkQuery.refetch()}
        checkValue={checkValue}
        setCheckValue={setCheckValue}
        currency={currency}
        dirty={dirty}
        hasConstraints={policyQuery.data?.constraints.length ? policyQuery.data.constraints.length > 0 : false}
        guardrailsAvailable={checkQuery.data ? checkQuery.data.targetGuardrails.length > 0 || checkQuery.data.currentGuardrails.length > 0 : false}
      />

      <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ xs: "flex-start", lg: "center" }}>
            <Box>
              <Typography variant="h6" component="h2">
                Historical rebalancing simulation
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 820 }}>
                Start with the saved allocation, let weights drift with daily total returns, and rebalance only at scheduled reviews when a band is breached.
                This shows when the policy would have acted in the past — it does not predict future breaches.
              </Typography>
            </Box>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "stretch", sm: "flex-end" }} flexWrap="wrap" useFlexGap>
              <TextField
                type="date"
                label="From (optional)"
                value={simFrom}
                onChange={(e) => setSimFrom(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: { xs: "100%", sm: 180 } }}
              />
              <TextField
                type="date"
                label="To (optional)"
                value={simTo}
                onChange={(e) => setSimTo(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: { xs: "100%", sm: 180 } }}
              />
              <Button variant="outlined" startIcon={<PlayArrowRoundedIcon />} onClick={() => setSimReq({ from: simFrom, to: simTo })} disabled={simQuery.isFetching}>
                Run simulation
              </Button>
            </Stack>
          </Stack>

          {simQuery.isError ? <ErrorPanel title="Could not run the simulation" error={simQuery.error} onRetry={() => simQuery.refetch()} /> : null}
          {simQuery.isLoading && !simQuery.data ? (
            <Stack spacing={2}>
              <Skeleton variant="rounded" height={86} sx={{ borderRadius: 1.25 }} />
              <Skeleton variant="rounded" height={180} sx={{ borderRadius: 1.25 }} />
            </Stack>
          ) : null}

          {simQuery.data ? <SimulationView sim={simQuery.data} /> : null}
        </Stack>
      </Paper>

      <InstrumentPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleAddTarget}
        excludeIds={excludedIds}
        title="Add target instrument"
      />
      {unsavedDialog}
    </Stack>
  );
}
