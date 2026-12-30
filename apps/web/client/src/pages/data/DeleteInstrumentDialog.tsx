import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import type { DataStatusItem } from "../../types";

interface Props {
  item: DataStatusItem | null;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export default function DeleteInstrumentDialog({ item, pending, error, onClose, onConfirm }: Props) {
  if (!item) return null;
  const i = item.instrument;
  return (
    <Dialog open onClose={pending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Delete {i.symbol}?</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">
          This permanently removes <b>{i.name}</b> from the data catalogue, including{" "}
          {item.barCount > 0 ? `${item.barCount.toLocaleString("en-US")} stored price days` : "its stored price history"}
          {i.kind === "etf" && item.snapshotDate ? " and its ETF composition snapshots" : ""}. This cannot be undone.
        </Typography>
        <Alert severity="info" sx={{ mt: 1.75, borderRadius: 1.25 }}>
          Instruments held by a portfolio or listed as a rebalance target cannot be deleted. Remove them from those
          portfolios first.
        </Alert>
        {error ? (
          <Alert severity="error" sx={{ mt: 1.5, borderRadius: 1.25 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button color="error" variant="contained" onClick={onConfirm} disabled={pending}>
          {pending ? "Deleting…" : "Delete instrument"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
