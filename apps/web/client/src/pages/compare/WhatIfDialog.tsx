import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import type { Instrument, Portfolio } from "../../types";
import { fmtMoney, fmtPct } from "../../format";
import InstrumentPicker from "../../components/InstrumentPicker";
import { formatWeightInput } from "../dashboard/draft";
import { whatIfBaseRows, whatIfTotal, type WhatIfRow, type WhatIfState } from "./compareModel";

export default function WhatIfDialog({
  open,
  initialState,
  portfolios,
  selectedIds,
  onClose,
  onApply,
}: {
  open: boolean;
  initialState: WhatIfState | null;
  portfolios: Portfolio[];
  selectedIds: string[];
  onClose: () => void;
  onApply: (state: WhatIfState) => void;
}) {
  const [baseId, setBaseId] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<WhatIfRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const startFromBase = (base: Portfolio) => {
    setBaseId(base.id);
    setName(`${base.name} (what-if)`);
    setRows(whatIfBaseRows(base));
    setFormError(null);
  };

  useEffect(() => {
    if (!open) return;
    if (initialState) {
      setBaseId(initialState.basePortfolioId);
      setName(initialState.name);
      setRows(initialState.rows.map((r) => ({ ...r })));
      setFormError(null);
    } else {
      const base = portfolios.find((p) => selectedIds.includes(p.id)) ?? portfolios[0];
      if (base) startFromBase(base);
    }
    // Only initialise when the dialog opens; portfolio refetches must not discard edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const normalizeRows = () => {
    const weights = rows.map((r) => Number(r.weight) || 0);
    const sum = weights.reduce((a, b) => a + b, 0);
    if (rows.length === 0) return;
    if (sum <= 0) {
      const even = Number((100 / rows.length).toFixed(2));
      const last = Number((100 - even * (rows.length - 1)).toFixed(2));
      setRows(rows.map((r, i) => ({ ...r, weight: String(i === rows.length - 1 ? last : even) })));
      return;
    }
    const rounded = weights.map((w) => Number(((w / sum) * 100).toFixed(2)));
    const diff = Number((100 - rounded.reduce((a, b) => a + b, 0)).toFixed(2));
    const idx = weights.reduce((best, w, i) => (w > weights[best] ? i : best), 0);
    rounded[idx] = Number((rounded[idx] + diff).toFixed(2));
    setRows(rows.map((r, i) => ({ ...r, weight: String(rounded[i]) })));
  };

  const addInstrument = (instrument: Instrument) => {
    setFormError(null);
    setRows((prev) => {
      if (prev.some((r) => r.instrument.id === instrument.id)) return prev;
      const remaining = 100 - whatIfTotal(prev);
      return [...prev, { instrument, weight: remaining > 0.0001 ? formatWeightInput(remaining / 100) : "0" }];
    });
  };

  const total = whatIfTotal(rows);
  const positive = rows.filter((r) => (Number(r.weight) || 0) > 0);
  const errors: string[] = [];
  if (!name.trim()) errors.push("Give the what-if copy a name.");
  if (positive.length === 0) errors.push("Add at least one holding with a positive weight.");
  if (rows.some((r) => !Number.isFinite(Number(r.weight)) || Number(r.weight) < 0)) errors.push("Weights must be zero or positive.");
  if (positive.length > 0 && Math.abs(total - 100) > 0.02) {
    errors.push(`Weights currently total ${Number(total.toFixed(2))}%. They must sum to 100%.`);
  }
  if (!baseId) errors.push("Choose a base portfolio.");

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 0.75 }}>
        What-if copy
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
          Compare a temporary variation without saving it or changing the original portfolio. Start from a saved portfolio and adjust holdings and weights.
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) minmax(0, 1.35fr)" } }}>
            <TextField
              select
              label="Base portfolio"
              value={baseId}
              onChange={(e) => {
                const base = portfolios.find((p) => p.id === e.target.value);
                if (base) startFromBase(base);
              }}
              helperText="Inherits currency, settings and growth overrides"
              fullWidth
            >
              {portfolios.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="What-if name"
              value={name}
              onChange={(e) => {
                setFormError(null);
                setName(e.target.value);
              }}
              fullWidth
            />
          </Box>

          {rows.length === 0 ? (
            <Alert severity="info" sx={{ borderRadius: 1.25 }}>
              No holdings yet. Add an ETF, stock or cash to build the what-if copy.
            </Alert>
          ) : (
            <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
              <Table size="small" sx={{ minWidth: 520 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Holding</TableCell>
                    <TableCell align="right" sx={{ width: 140 }}>
                      Weight
                    </TableCell>
                    <TableCell align="right" sx={{ width: 48 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.instrument.id} hover>
                      <TableCell>
                        <Typography sx={{ fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }} noWrap>
                          {r.instrument.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 600 }}>
                          {r.instrument.symbol}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <TextField
                          value={r.weight}
                          onChange={(e) => {
                            setFormError(null);
                            const value = e.target.value;
                            setRows((prev) => prev.map((x) => (x.instrument.id === r.instrument.id ? { ...x, weight: value } : x)));
                          }}
                          sx={{ width: 108, "& input": { textAlign: "right" } }}
                          slotProps={{
                            htmlInput: { inputMode: "decimal", "aria-label": `${r.instrument.symbol} what-if weight in percent` },
                            input: { endAdornment: <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>%</Typography> },
                          }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <IconButton
                          size="small"
                          aria-label={`Remove ${r.instrument.symbol} from what-if`}
                          onClick={() => setRows((prev) => prev.filter((x) => x.instrument.id !== r.instrument.id))}
                          sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}
                        >
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between">
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button variant="outlined" size="small" startIcon={<AddRoundedIcon />} onClick={() => setPickerOpen(true)}>
                Add holding
              </Button>
              <Button variant="text" size="small" onClick={normalizeRows} disabled={rows.length === 0}>
                Normalize to 100%
              </Button>
            </Stack>
            <Chip
              label={`Total ${Number.isFinite(total) ? Number(total.toFixed(2)) : 0}%`}
              size="small"
              color={Math.abs(total - 100) <= 0.02 ? "success" : "warning"}
              variant={Math.abs(total - 100) <= 0.02 ? "outlined" : "filled"}
            />
          </Stack>

          {(errors.length > 0) && (name.length > 0 || rows.length > 0) ? (
            <Alert severity="warning" sx={{ borderRadius: 1.25 }}>
              <Stack component="ul" spacing={0.25} sx={{ m: 0, pl: 2.2 }}>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </Stack>
            </Alert>
          ) : null}
          {formError ? (
            <Alert severity="error" sx={{ borderRadius: 1.25 }}>
              {formError}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={errors.length > 0}
          onClick={() => {
            if (errors.length > 0) return;
            const invalidRow = rows.find((r) => (Number(r.weight) || 0) > 0 && !Number.isFinite(Number(r.weight)));
            if (invalidRow) {
              setFormError("Weights must be numbers.");
              return;
            }
            onApply({ basePortfolioId: baseId, name: name.trim(), rows: rows.map((r) => ({ ...r })) });
          }}
        >
          Apply what-if
        </Button>
      </DialogActions>
      <InstrumentPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={addInstrument}
        excludeIds={rows.map((r) => r.instrument.id)}
        title="Add holding to what-if"
      />
    </Dialog>
  );
}
