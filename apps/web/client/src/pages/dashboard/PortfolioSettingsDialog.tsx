import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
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
import { listInstruments, updatePortfolio } from "../../api";
import type { Instrument, Portfolio } from "../../types";
import { CURRENCIES, currencySymbol, LOOKBACK_OPTIONS } from "../../format";
import {
  draftEqual,
  draftFromPortfolio,
  draftToPayload,
  targetSettingsErrors,
  type PortfolioDraft,
} from "./draft";

interface Props {
  portfolio: Portfolio;
  open: boolean;
  onClose: () => void;
}

export default function PortfolioSettingsDialog({ portfolio, open, onClose }: Props) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PortfolioDraft | null>(null);
  const [baseline, setBaseline] = useState<PortfolioDraft | null>(null);

  const catalogueQuery = useQuery({
    queryKey: ["instruments", "local", "all"],
    queryFn: () => listInstruments("", true),
    enabled: open,
    staleTime: 60_000,
  });
  const cashByCurrency = useMemo(() => {
    const map: Record<string, Instrument> = {};
    for (const inst of catalogueQuery.data?.items ?? []) {
      if (inst.kind === "cash") map[inst.currency] = inst;
    }
    return map;
  }, [catalogueQuery.data]);

  const mutation = useMutation({
    mutationFn: (current: PortfolioDraft) => updatePortfolio(portfolio.id, draftToPayload(portfolio, current)),
    onSuccess: (updated) => {
      queryClient.setQueryData(["portfolio", updated.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["portfolios"] });
      void queryClient.invalidateQueries({ queryKey: ["performance", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["projection", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["projection-simulation", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["holding-overview", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["compare"] });
      void queryClient.invalidateQueries({ queryKey: ["rebalance-check", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["simulation", updated.id] });
      onClose();
    },
  });

  // Load fresh values whenever the dialog opens or the saved portfolio revision changes.
  useEffect(() => {
    if (!open) return;
    const fresh = draftFromPortfolio(portfolio);
    setDraft(fresh);
    setBaseline(fresh);
    mutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, portfolio.id, portfolio.revision]);

  const dirty = Boolean(draft && baseline && !draftEqual(draft, baseline));
  const errors: string[] = [];
  if (draft) {
    if (!draft.name.trim()) errors.push("A portfolio name is required.");
    if (draft.name.trim().length > 120) errors.push("The portfolio name must be at most 120 characters.");
    errors.push(...targetSettingsErrors(draft));
    if (draft.holdings.some((h) => h.instrument.kind === "cash" && h.instrument.currency !== draft.baseCurrency)) {
      errors.push(`Cash must be converted to ${draft.baseCurrency}. Refresh the instrument catalogue or remove the cash line on Overview first.`);
    }
  }
  const pending = mutation.isPending;

  const update = (fn: (d: PortfolioDraft) => PortfolioDraft) => {
    if (mutation.isError) mutation.reset();
    setDraft((prev) => (prev ? fn(prev) : prev));
  };

  const setBaseCurrency = (currency: string) => {
    update((d) => {
      const cash = cashByCurrency[currency];
      if (!cash) return { ...d, baseCurrency: currency };
      return {
        ...d,
        baseCurrency: currency,
        holdings: d.holdings.map((h) =>
          h.instrument.kind === "cash" ? { ...h, key: cash.id, instrument: cash } : h,
        ),
      };
    });
  };

  return (
    <Dialog open={open} onClose={pending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 0.5 }}>Portfolio settings</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          One set of defaults for every tab: name and base currency identify the portfolio; the Overview chart starts from the initial capital; the
          Savings target projection uses the contribution, target, horizon, lookback and history window; and the Rebalance check sizes trades from the
          initial capital.
        </Typography>

        {draft ? (
          <Stack spacing={2}>
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1.7fr) minmax(130px, 0.8fr)" } }}>
              <TextField
                label="Portfolio name"
                autoFocus
                value={draft.name}
                onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
                fullWidth
              />
              <TextField
                select
                label="Base currency"
                value={draft.baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                helperText="Analysis currency"
                fullWidth
              >
                {CURRENCIES.map((c) => (
                  <MenuItem key={c} value={c}>
                    {currencySymbol(c).trim()} {c}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <TextField
              label="Initial capital"
              type="number"
              value={draft.initialCapital}
              onChange={(e) => update((d) => ({ ...d, initialCapital: e.target.value }))}
              helperText={`Starting value in ${draft.baseCurrency} for Overview, Savings target and Rebalance check.`}
              fullWidth
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField
                label="Monthly contribution"
                type="number"
                value={draft.monthlyContribution}
                onChange={(e) => update((d) => ({ ...d, monthlyContribution: e.target.value }))}
                helperText="Added at the end of each month"
                fullWidth
              />
              <TextField
                label="Target amount"
                type="number"
                value={draft.targetAmount}
                onChange={(e) => update((d) => ({ ...d, targetAmount: e.target.value }))}
                helperText={`Savings goal in ${draft.baseCurrency}`}
                fullWidth
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField
                label="Target duration (years)"
                type="number"
                value={draft.targetYears}
                onChange={(e) => update((d) => ({ ...d, targetYears: e.target.value }))}
                helperText="Horizon, 1–80 years"
                fullWidth
              />
              <TextField
                select
                label="Growth lookback"
                value={draft.projectionLookbackYears}
                onChange={(e) => update((d) => ({ ...d, projectionLookbackYears: Number(e.target.value) }))}
                helperText="Trailing history used for each holding's CAGR"
                fullWidth
              >
                {LOOKBACK_OPTIONS.map((o) => (
                  <MenuItem key={o.value} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField
              select
              label="History window"
              value={draft.projectionWindowMode}
              onChange={(e) =>
                update((d) => ({ ...d, projectionWindowMode: e.target.value as PortfolioDraft["projectionWindowMode"] }))
              }
              helperText="Common window compares all holdings over the same dates; per-holding uses each fund's own history, which can mix different market periods."
              fullWidth
            >
              <MenuItem value="common">Common window across holdings</MenuItem>
              <MenuItem value="per_holding">Per-holding history</MenuItem>
            </TextField>

            {dirty && errors.length > 0 ? (
              <Alert severity="warning" sx={{ borderRadius: 1.25 }}>
                <Stack component="ul" spacing={0.25} sx={{ m: 0, pl: 2.2 }}>
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </Stack>
              </Alert>
            ) : null}
            {mutation.isError ? (
              <Alert severity="error" sx={{ borderRadius: 1.25 }}>
                {mutation.error instanceof Error ? mutation.error.message : "Could not save portfolio settings."}
              </Alert>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={!draft || !dirty || errors.length > 0 || pending}
          onClick={() => draft && mutation.mutate(draft)}
        >
          {pending ? "Saving…" : "Save settings"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
