import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { checkInstrumentISIN, setInstrumentISIN } from "../../api";
import type { DataStatusItem, ISINCheckResult, ISINUpdateResult } from "../../types";
import { fmtDate } from "../../format";

interface Props {
  item: DataStatusItem | null;
  onClose: () => void;
  onSaved: (result: ISINUpdateResult) => void;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error";
}

function listingSummary(profile: ISINCheckResult["profile"]): string {
  if (!profile) return "";
  const parts = profile.listings.slice(0, 4).map((l) => {
    const code = l.reuters && l.reuters !== "-" ? l.reuters : l.ticker && l.ticker !== "-" ? l.ticker : l.code;
    return `${l.exchange || l.code} (${code})`;
  });
  const suffix = profile.listings.length > parts.length ? ` +${profile.listings.length - parts.length} more` : "";
  return parts.join(" · ") + suffix;
}

export default function EditInstrumentDialog({ item, onClose, onSaved }: Props) {
  const [isin, setIsin] = useState(() => item?.instrument.isin ?? "");
  const [check, setCheck] = useState<ISINCheckResult | null>(null);
  const [checkedValue, setCheckedValue] = useState("");
  const [confirmMismatch, setConfirmMismatch] = useState(false);

  const itemId = item?.instrument.id ?? "";
  const normalized = isin.trim().toUpperCase();
  const isEtf = item?.instrument.kind === "etf";
  const currentCheck = check && check.isin === normalized ? check : null;

  const checkMutation = useMutation({
    mutationFn: (value: string) => checkInstrumentISIN(itemId, value),
    onSuccess: (res) => setCheck(res),
  });
  const saveMutation = useMutation({
    mutationFn: () => setInstrumentISIN(itemId, normalized, confirmMismatch),
    onSuccess: (res) => onSaved(res),
  });

  useEffect(() => {
    if (!item) return;
    setIsin(item.instrument.isin ?? "");
    setCheck(null);
    setCheckedValue("");
    setConfirmMismatch(false);
    checkMutation.reset();
    saveMutation.reset();
    // Reset only when a different row is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  useEffect(() => {
    setConfirmMismatch(false);
  }, [normalized]);

  useEffect(() => {
    if (!item || normalized.length !== 12 || checkedValue === normalized) return;
    const handle = setTimeout(() => {
      setCheckedValue(normalized);
      checkMutation.mutate(normalized);
    }, 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, checkedValue, itemId]);

  const runCheck = () => {
    if (!normalized) return;
    setCheckedValue(normalized);
    checkMutation.mutate(normalized);
  };

  const checking = checkMutation.isPending && checkMutation.variables === normalized;
  const canSave =
    Boolean(item) &&
    Boolean(currentCheck?.valid) &&
    (!isEtf || !currentCheck?.found || Boolean(currentCheck.match.matched) || confirmMismatch) &&
    !saveMutation.isPending;

  const handleClose = () => {
    if (saveMutation.isPending) return;
    saveMutation.reset();
    onClose();
  };

  return (
    <Dialog open={Boolean(item)} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>Edit ISIN{item ? ` — ${item.instrument.symbol}` : ""}</DialogTitle>
      <DialogContent>
        {item ? (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {item.instrument.name}
              {item.instrument.isin ? ` · current ISIN ${item.instrument.isin}` : " · no ISIN stored yet"}
            </Typography>
            <TextField
              label="ISIN"
              value={isin}
              onChange={(e) => setIsin(e.target.value.toUpperCase().replace(/\s+/g, ""))}
              placeholder="e.g. IE00BK5BQT80"
              autoFocus
              fullWidth
              error={Boolean(currentCheck && !currentCheck.valid) || isin.length > 0 && isin.length < 12 && checkedValue === normalized}
              helperText={
                isEtf
                  ? item.snapshotDate
                    ? `Current composition snapshot is from ${fmtDate(item.snapshotDate)}. Saving a new ISIN loads the latest justETF snapshot.`
                    : "Checked against justETF before saving. Saving loads the fund composition for this ETF."
                  : "ISIN is stored as instrument metadata. justETF composition lookup only applies to ETFs."
              }
            />
            {checking ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={16} />
                <Typography variant="body2" color="text.secondary">
                  Checking ISIN against justETF…
                </Typography>
              </Stack>
            ) : null}
            {checkMutation.isError ? (
              <Alert
                severity="error"
                action={
                  <Button color="inherit" size="small" onClick={runCheck}>
                    Retry
                  </Button>
                }
              >
                {errorMessage(checkMutation.error)}
              </Alert>
            ) : null}
            {currentCheck && !currentCheck.valid ? <Alert severity="error">{currentCheck.error}</Alert> : null}
            {currentCheck && currentCheck.valid && !isEtf ? (
              <Alert severity="info">{currentCheck.message ?? "ISIN format is valid."}</Alert>
            ) : null}
            {currentCheck && currentCheck.valid && isEtf && currentCheck.found && currentCheck.profile ? (
              <Alert severity={currentCheck.match.matched ? "success" : "warning"}>
                <Typography sx={{ fontWeight: 700, fontSize: "0.88rem" }}>{currentCheck.profile.name}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  justETF ticker {currentCheck.profile.ticker || "—"} · ISIN {currentCheck.profile.isin}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                  Listings: {listingSummary(currentCheck.profile)}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.75 }}>
                  {currentCheck.message}
                </Typography>
                {!currentCheck.match.matched ? (
                  <FormControlLabel
                    sx={{ mt: 0.5, alignItems: "flex-start" }}
                    control={
                      <Checkbox
                        size="small"
                        checked={confirmMismatch}
                        onChange={(e) => setConfirmMismatch(e.target.checked)}
                        sx={{ py: 0.25 }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ pt: 0.25 }}>
                        Use this ISIN anyway — composition will belong to the fund shown above.
                      </Typography>
                    }
                  />
                ) : null}
              </Alert>
            ) : null}
            {currentCheck && currentCheck.valid && isEtf && !currentCheck.found ? (
              <Alert severity="warning">
                <Typography sx={{ fontWeight: 700, fontSize: "0.88rem" }}>Could not verify this ISIN on justETF</Typography>
                <Typography variant="body2" sx={{ mt: 0.25 }}>
                  {currentCheck.error}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                  You can still save the ISIN. Composition will be loaded on refresh if justETF covers the fund later.
                </Typography>
              </Alert>
            ) : null}
            {isin.length > 0 && isin.length < 12 && !checking ? (
              <Typography variant="caption" color="text.secondary">
                An ISIN has 12 characters. The check runs automatically once the full ISIN is entered.
              </Typography>
            ) : null}
            {saveMutation.error ? <Alert severity="error">{errorMessage(saveMutation.error)}</Alert> : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={handleClose} disabled={saveMutation.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => saveMutation.mutate()} disabled={!canSave}>
          {saveMutation.isPending ? "Saving…" : isEtf ? "Save ISIN & load composition" : "Save ISIN"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
