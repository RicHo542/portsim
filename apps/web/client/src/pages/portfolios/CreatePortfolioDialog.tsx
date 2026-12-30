import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { createPortfolio } from "../../api";
import type { Portfolio } from "../../types";
import { CURRENCIES } from "../../format";

export default function CreatePortfolioDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (p: Portfolio) => void;
}) {
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [initial, setInitial] = useState("10000");
  const [monthly, setMonthly] = useState("300");
  const [target, setTarget] = useState("500000");
  const [years, setYears] = useState("25");
  const [lookback, setLookback] = useState("10");
  const [formError, setFormError] = useState<string | null>(null);

  const reset = () => {
    setName("");
    setCurrency("EUR");
    setInitial("10000");
    setMonthly("300");
    setTarget("500000");
    setYears("25");
    setLookback("10");
    setFormError(null);
  };

  const mutation = useMutation({
    mutationFn: () =>
      createPortfolio({
        name: name.trim(),
        baseCurrency: currency,
        initialCapital: Number(initial),
        monthlyContribution: Number(monthly),
        targetAmount: Number(target),
        targetYears: Math.round(Number(years)),
        projectionLookbackYears: Number(lookback),
        projectionWindowMode: "common",
        growthOverrides: {},
        holdings: [],
      }),
    onSuccess: (p) => {
      reset();
      onCreated(p);
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not create portfolio"),
  });

  const close = () => {
    if (mutation.isPending) return;
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 0.5 }}>Create a portfolio</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Start with a cash position and then shape the allocation on the dashboard.
        </Typography>
        <Stack spacing={2}>
          <TextField label="Name" autoFocus fullWidth value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Retirement 80/20" />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField select label="Base currency" fullWidth value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <MenuItem key={c} value={c}>
                  {c}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Initial capital" type="number" fullWidth value={initial} onChange={(e) => setInitial(e.target.value)} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField label="Monthly contribution" type="number" fullWidth value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            <TextField label="Target amount" type="number" fullWidth value={target} onChange={(e) => setTarget(e.target.value)} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField label="Target duration (years)" type="number" fullWidth value={years} onChange={(e) => setYears(e.target.value)} />
            <TextField select label="Growth lookback" fullWidth value={lookback} onChange={(e) => setLookback(e.target.value)}>
              <MenuItem value="3">3 years</MenuItem>
              <MenuItem value="5">5 years</MenuItem>
              <MenuItem value="10">10 years</MenuItem>
              <MenuItem value="0">Max available</MenuItem>
            </TextField>
          </Stack>
          {formError ? <Alert severity="error" sx={{ borderRadius: 1 }}>{formError}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={close} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={mutation.isPending || !name.trim()}
          onClick={() => {
            setFormError(null);
            if (!Number.isFinite(Number(initial)) || Number(initial) < 0) return setFormError("Initial capital must be zero or positive.");
            if (!Number.isFinite(Number(monthly)) || Number(monthly) < 0) return setFormError("Monthly contribution must be zero or positive.");
            if (!Number.isFinite(Number(target)) || Number(target) < 0) return setFormError("Target amount must be zero or positive.");
            if (!Number.isInteger(Number(years)) || Number(years) < 1 || Number(years) > 80)
              return setFormError("Target duration must be a whole number between 1 and 80.");
            mutation.mutate();
          }}
        >
          {mutation.isPending ? "Creating…" : "Create portfolio"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
