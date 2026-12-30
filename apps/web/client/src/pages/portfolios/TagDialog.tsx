import { useEffect, useState } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { Portfolio } from "../../types";

function parseTagInput(text: string): { tags: string[]; error: string | null } {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of text.split(",")) {
    const tag = part.trim().replace(/\s+/g, " ");
    if (!tag) continue;
    if ([...tag].length > 24) return { tags, error: "Each tag must be at most 24 characters." };
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (tags.length > 8) return { tags, error: "A portfolio can have at most 8 tags." };
  return { tags, error: null };
}

export default function TagDialog({
  portfolio,
  onClose,
  onSave,
  pending,
  error,
}: {
  portfolio: Portfolio | null;
  onClose: () => void;
  onSave: (tags: string[]) => void;
  pending: boolean;
  error: string | null;
}) {
  const [text, setText] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (portfolio) {
      setText(portfolio.tags.join(", "));
      setLocalError(null);
    }
  }, [portfolio]);

  const parsed = parseTagInput(text);
  const dialogError = localError ?? parsed.error ?? error;

  return (
    <Dialog open={portfolio !== null} onClose={pending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Edit tags</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.75 }}>
          Tags are searchable on this page. Separate them with commas; up to 8 tags, 24 characters each.
        </Typography>
        <TextField
          autoFocus
          fullWidth
          label="Tags"
          placeholder="e.g. retirement, core, etf"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setLocalError(null);
          }}
          error={Boolean(dialogError)}
          helperText={dialogError ?? "For example: retirement, core, long-term"}
        />
        {parsed.tags.length > 0 ? (
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
            {parsed.tags.map((tag) => (
              <Chip key={tag} label={tag} size="small" variant="outlined" color="secondary" />
            ))}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={pending || Boolean(parsed.error)}
          onClick={() => {
            if (parsed.error) {
              setLocalError(parsed.error);
              return;
            }
            onSave(parsed.tags);
          }}
        >
          {pending ? "Saving…" : "Save tags"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
