import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import UndoRoundedIcon from "@mui/icons-material/UndoRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import { useTheme } from "@mui/material/styles";
import { listInstruments } from "../../api";
import type { Instrument } from "../../types";
import { instrumentKindStyle, useAppTokens } from "../../theme";
import { currencySymbol, fmtMoney, fmtPct, instrumentKindLabel } from "../../format";
import {
  amountsFromWeights,
  deriveAmounts,
  type AllocationInputMode,
} from "../../allocation";
import AllocationModeToggle from "../../components/AllocationModeToggle";
import InstrumentPicker from "../../components/InstrumentPicker";
import { draftErrors, draftWeightSum, formatWeightInput, normalizeDraft, type PortfolioDraft } from "./draft";

interface Props {
  portfolioId: string;
  draft: PortfolioDraft;
  dirty: boolean;
  /** Live exposure charts rendered as part of the builder, below the holdings. */
  preview?: ReactNode;
  update: (fn: (d: PortfolioDraft) => PortfolioDraft) => void;
  onSave: () => void;
  onRevert: () => void;
  onDuplicate: () => void;
  saving: boolean;
  duplicating: boolean;
  saveError: string | null;
  savedNotice: string | null;
}

function KindBadge({ kind }: { kind: string }) {
  const theme = useTheme();
  const label = kind === "etf" ? "ETFs" : kind === "stock" ? "ST" : kind === "other" ? "OT" : "CA";
  const style = instrumentKindStyle(theme, kind);
  return (
    <Box
      sx={{
        width: 30,
        height: 30,
        borderRadius: 1,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        fontSize: "0.62rem",
        fontWeight: 800,
        letterSpacing: "0.02em",
        color: style.color,
        bgcolor: style.bgcolor,
      }}
      aria-label={instrumentKindLabel(kind)}
    >
      {label}
    </Box>
  );
}

export default function AllocationEditor({
  portfolioId,
  draft,
  dirty,
  preview,
  update,
  onSave,
  onRevert,
  onDuplicate,
  saving,
  duplicating,
  saveError,
  savedNotice,
}: Props) {
  const tokens = useAppTokens();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [mode, setMode] = useState<AllocationInputMode>("weights");
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const catalogue = useQuery({
    queryKey: ["instruments", "local", "all"],
    queryFn: () => listInstruments("", true),
    staleTime: 30_000,
  });
  const cashByCurrency = useMemo(() => {
    const map: Record<string, Instrument> = {};
    for (const inst of catalogue.data?.items ?? []) {
      if (inst.kind === "cash") map[inst.currency] = inst;
    }
    return map;
  }, [catalogue.data]);

  const snapshotAmounts = (d: PortfolioDraft) => {
    const capital = Number(d.initialCapital) || 0;
    return amountsFromWeights(
      d.holdings.map((h) => ({ id: h.key, weightPct: Number(h.weight) || 0 })),
      capital,
    );
  };

  // A different portfolio starts back in weights mode.
  useEffect(() => {
    setMode("weights");
    setAmounts({});
  }, [portfolioId]);

  // Whenever the draft is clean (after mount, save, revert or a settings
  // change), money inputs are rebuilt from the saved starting capital and
  // weights. While editing, the raw amount strings stay local so typing never
  // jumps because of normalisation or rounding.
  const cleanSnapshot = snapshotAmounts(draft);
  const effectiveAmounts = mode === "amounts" && !dirty ? cleanSnapshot : amounts;

  const amountDerivation = useMemo(
    () => deriveAmounts(draft.holdings.map((h) => ({ id: h.key })), effectiveAmounts),
    [draft.holdings, effectiveAmounts],
  );

  const baseErrors = draftErrors(draft);
  const weightsIrrelevant = mode === "amounts" && draft.holdings.length > 0;
  const amountErrors: string[] = [];
  if (mode === "amounts") {
    if (amountDerivation.invalid) {
      amountErrors.push("Amounts must be valid numbers that are zero or positive.");
    } else if (draft.holdings.length > 0 && amountDerivation.totalIsZero) {
      amountErrors.push("Enter at least one amount above zero.");
    }
  }
  const errors = [
    ...baseErrors.filter(
      (e) =>
        !(
          weightsIrrelevant &&
          (e.includes("Weights currently total") || e.includes("Add at least one holding with a positive weight"))
        ),
    ),
    ...amountErrors,
  ];

  const sum = draftWeightSum(draft);
  const sumOk = Math.abs(sum - 100) <= 0.02;
  const totalAmount = amountDerivation.total;
  const amountOk = !amountDerivation.invalid && totalAmount > 0;
  const startingCapital = Number(draft.initialCapital) || 0;
  const totalValue = mode === "amounts" ? totalAmount : (startingCapital * sum) / 100;
  const excludes = draft.holdings.map((h) => h.key);
  const hasCash = draft.holdings.some((h) => h.instrument.kind === "cash");
  const currency = draft.baseCurrency;

  const switchMode = (next: AllocationInputMode) => {
    if (next === mode) return;
    if (next === "amounts") setAmounts(cleanSnapshot);
    setMode(next);
  };

  const setAmount = (key: string, value: string) => {
    const nextAmounts = { ...effectiveAmounts, [key]: value };
    setAmounts(nextAmounts);
    update((d) => {
      const derived = deriveAmounts(d.holdings.map((h) => ({ id: h.key })), nextAmounts);
      return {
        ...d,
        holdings: d.holdings.map((h) => ({ ...h, weight: derived.weights[h.key] ?? "0" })),
        initialCapital: derived.invalid ? d.initialCapital : String(Number(derived.total.toFixed(2))),
      };
    });
  };

  const removeHolding = (key: string) => {
    if (mode === "amounts") {
      const nextAmounts = { ...effectiveAmounts };
      delete nextAmounts[key];
      setAmounts(nextAmounts);
      update((d) => {
        const holdings = d.holdings.filter((x) => x.key !== key);
        const derived = deriveAmounts(holdings.map((h) => ({ id: h.key })), nextAmounts);
        return {
          ...d,
          holdings: holdings.map((h) => ({ ...h, weight: derived.weights[h.key] ?? "0" })),
          initialCapital: derived.invalid ? d.initialCapital : String(Number(derived.total.toFixed(2))),
        };
      });
      return;
    }
    update((d) => ({ ...d, holdings: d.holdings.filter((x) => x.key !== key) }));
  };

  const addInstrument = (instrument: Instrument) => {
    setPickerError(null);
    if (instrument.kind === "cash" && hasCash) {
      setPickerError("Only one cash line is allowed. Remove the existing cash line first.");
      return;
    }
    if (mode === "amounts") {
      const cashOnly = draft.holdings.length === 1 && draft.holdings[0].instrument.kind === "cash";
      const nextAmounts: Record<string, string> = { ...effectiveAmounts, [instrument.id]: "" };
      // A fresh portfolio starts as 100% cash. Adding the first real asset in
      // amounts mode transfers that cash amount so the new asset starts at the
      // same volume instead of forcing a retype.
      if (cashOnly && instrument.kind !== "cash") {
        nextAmounts[draft.holdings[0].key] = "";
        nextAmounts[instrument.id] = effectiveAmounts[draft.holdings[0].key] ?? "";
      }
      setAmounts(nextAmounts);
      update((d) => {
        if (d.holdings.some((h) => h.key === instrument.id)) return d;
        const holdings = [...d.holdings, { key: instrument.id, instrument, weight: "0" }];
        const derived = deriveAmounts(holdings.map((h) => ({ id: h.key })), nextAmounts);
        return {
          ...d,
          holdings: holdings.map((h) => ({ ...h, weight: derived.weights[h.key] ?? "0" })),
          initialCapital: derived.invalid ? d.initialCapital : String(Number(derived.total.toFixed(2))),
        };
      });
      return;
    }
    update((d) => {
      if (d.holdings.some((h) => h.key === instrument.id)) return d;
      const rem = 100 - draftWeightSum(d);
      let holdings = d.holdings;
      let weight = rem > 0.0001 ? formatWeightInput(rem / 100) : "0";
      // A fresh portfolio starts as 100% cash. When the first real asset is
      // added, let it take over that weight instead of arriving at 0%.
      if (rem <= 0.0001 && instrument.kind !== "cash" && holdings.length === 1 && holdings[0].instrument.kind === "cash") {
        weight = holdings[0].weight;
        holdings = holdings.map((h) => ({ ...h, weight: "0" }));
      }
      return { ...d, holdings: [...holdings, { key: instrument.id, instrument, weight }] };
    });
  };

  const addCash = () => {
    setPickerError(null);
    const cash = cashByCurrency[draft.baseCurrency];
    if (!cash) {
      setPickerError(`No cash instrument exists for ${draft.baseCurrency}. Add one from the Data page.`);
      return;
    }
    if (hasCash) {
      setPickerError("Only one cash line is allowed.");
      return;
    }
    addInstrument(cash);
  };

  return (
    <>
      <Paper sx={{ p: { xs: 2.25, md: 3 }, borderRadius: 1.5 }}>
        <Stack spacing={2.25}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: { xs: "flex-start", sm: "flex-start" }, justifyContent: "space-between" }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="h6" component="h2">
                  Portfolio builder
                </Typography>
                {dirty ? (
                  <Chip label="Unsaved changes" size="small" color="warning" />
                ) : (
                  <Chip label="Saved" size="small" variant="outlined" />
                )}
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35, maxWidth: 760 }}>
                {mode === "amounts"
                  ? "Enter the invested amount for each holding. Weights are derived from the amounts, and the total becomes the portfolio starting capital when you save."
                  : "Add ETFs, stocks and cash, adjust weights, or switch to amounts to enter invested values. The total of those amounts becomes the starting capital. Name, currency, target and other settings live in Portfolio settings."}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
              <AllocationModeToggle value={mode} onChange={switchMode} ariaLabel="Portfolio allocation input mode" />
              <Button size="small" startIcon={<UndoRoundedIcon />} onClick={onRevert} disabled={!dirty || saving}>
                Revert
              </Button>
              <Button
                size="small"
                variant="contained"
                startIcon={<SaveRoundedIcon />}
                onClick={onSave}
                disabled={!dirty || saving || errors.length > 0}
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </Stack>
          </Stack>

          <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: mode === "amounts" ? 620 : 640 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Asset</TableCell>
                  <TableCell>Type</TableCell>
                  {mode === "amounts" ? (
                    <>
                      <TableCell align="right" sx={{ width: 170 }}>
                        Amount ({currency})
                      </TableCell>
                      <TableCell align="right" sx={{ width: 96 }}>
                        Share
                      </TableCell>
                    </>
                  ) : (
                    <>
                      <TableCell align="right" sx={{ width: 140 }}>
                        Value ({currency})
                      </TableCell>
                      <TableCell align="right" sx={{ width: 150 }}>
                        Weight
                      </TableCell>
                    </>
                  )}
                  <TableCell align="right" sx={{ width: 56 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {draft.holdings.map((h) => (
                  <TableRow key={h.key} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <KindBadge kind={h.instrument.kind} />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 700, fontSize: "0.9rem", lineHeight: 1.25 }} noWrap>
                            {h.instrument.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 600, letterSpacing: "0.01em" }}>
                            {h.instrument.symbol}
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip label={h.instrument.kind === "cash" ? `${h.instrument.currency} cash` : instrumentKindLabel(h.instrument.kind)} size="small" variant="outlined" />
                    </TableCell>
                    {mode === "amounts" ? (
                      <>
                        <TableCell align="right">
                          <TextField
                            value={effectiveAmounts[h.key] ?? ""}
                            placeholder="0"
                            onChange={(e) => setAmount(h.key, e.target.value)}
                            sx={{ width: 140, "& input": { textAlign: "right" } }}
                            slotProps={{
                              htmlInput: { inputMode: "decimal", "aria-label": `${h.instrument.symbol} invested amount in ${currency}` },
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
                          <Typography
                            component="span"
                            sx={{ fontWeight: 700, color: (Number(h.weight) || 0) <= 0 ? "text.secondary" : "text.primary" }}
                          >
                            {amountOk ? fmtPct((Number(h.weight) || 0) / 100, 2) : "—"}
                          </Typography>
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell align="right" className="tabular">
                          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                            {fmtMoney((startingCapital * (Number(h.weight) || 0)) / 100, currency, 2)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <TextField
                            value={h.weight}
                            onChange={(e) => {
                              const value = e.target.value;
                              update((d) => ({ ...d, holdings: d.holdings.map((x) => (x.key === h.key ? { ...x, weight: value } : x)) }));
                            }}
                            sx={{ width: 118 }}
                            slotProps={{
                              htmlInput: { inputMode: "decimal", "aria-label": `${h.instrument.symbol} weight in percent` },
                              input: { endAdornment: <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>%</Typography> },
                            }}
                          />
                        </TableCell>
                      </>
                    )}
                    <TableCell align="right">
                      <Tooltip title={`Remove ${h.instrument.symbol}`}>
                        <IconButton
                          size="small"
                          aria-label={`Remove ${h.instrument.symbol}`}
                          onClick={() => removeHolding(h.key)}
                          sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
                {draft.holdings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <Typography color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
                        No holdings yet. Add an ETF, a stock or cash.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
              <TableFooter>
                <TableRow
                  sx={{
                    bgcolor: tokens.surfaceMutedStrong,
                    "& td": { borderTop: "1px solid", borderColor: "divider", py: 1.1 },
                  }}
                >
                  <TableCell sx={{ fontWeight: 750 }}>Total</TableCell>
                  <TableCell />
                  <TableCell align="right" className="tabular" sx={{ fontWeight: 750 }}>
                    {fmtMoney(totalValue, currency, 2)}
                  </TableCell>
                  <TableCell
                    align="right"
                    className="tabular"
                    sx={{
                      fontWeight: 750,
                      color: (mode === "amounts" ? amountOk : sumOk) ? "text.primary" : "warning.dark",
                    }}
                  >
                    {mode === "amounts" ? (amountOk ? fmtPct(1, 2) : "—") : fmtPct(sum / 100, 2)}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </TableContainer>

          {mode === "amounts" ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              Percentages are derived from the invested amounts. The total ({fmtMoney(totalAmount, currency, 2)}) becomes the portfolio starting capital and is
              saved with the allocation.
            </Typography>
          ) : null}

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between">
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Button variant="outlined" size="small" startIcon={<AddRoundedIcon />} onClick={() => setPickerOpen(true)}>
                Add instrument
              </Button>
              <Button variant="text" size="small" startIcon={<AddRoundedIcon />} onClick={addCash} disabled={hasCash}>
                Add cash
              </Button>
              {mode === "weights" ? (
                <Button
                  variant="text"
                  size="small"
                  disabled={draft.holdings.length === 0}
                  onClick={() => update((d) => normalizeDraft(d))}
                >
                  Normalize to 100%
                </Button>
              ) : null}
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent={{ xs: "space-between", sm: "flex-end" }}>
              <Button variant="text" size="small" startIcon={<ContentCopyRoundedIcon />} onClick={onDuplicate} disabled={duplicating || dirty}>
                {duplicating ? "Duplicating…" : "Duplicate"}
              </Button>
            </Stack>
          </Stack>

          {preview}

          {/* Information and warning messages sit at the very bottom of the builder. */}
          <Stack spacing={1.25}>
            {savedNotice ? (
              <Alert severity="success" sx={{ borderRadius: 1.25 }}>
                {savedNotice}
              </Alert>
            ) : null}
            {saveError ? (
              <Alert severity="error" sx={{ borderRadius: 1.25 }}>
                {saveError}
              </Alert>
            ) : null}
            {pickerError ? (
              <Alert severity="warning" sx={{ borderRadius: 1.25 }} onClose={() => setPickerError(null)}>
                {pickerError}
              </Alert>
            ) : null}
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
                The live exposure charts above use your draft {mode === "amounts" ? "amounts" : "weights"}. Performance, Exposure, Rebalance and Savings
                target use the saved portfolio until you click Save.
              </Alert>
            ) : null}
          </Stack>
        </Stack>
      </Paper>

      <InstrumentPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={addInstrument}
        excludeIds={excludes}
      />
    </>
  );
}
