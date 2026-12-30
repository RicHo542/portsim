import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import SearchIcon from "@mui/icons-material/Search";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import { addInstrument, listInstruments, searchInstruments } from "../api";
import type { Instrument, SearchItem } from "../types";
import { instrumentKindLabel } from "../format";
import { useAppTokens } from "../theme";
import { ErrorPanel, InlineLoading } from "./Feedback";

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (instrument: Instrument) => void;
  excludeIds?: string[];
  title?: string;
}

type PickerFilter = "all" | "etf" | "stock" | "other" | "local";

const FILTERS: Array<{ value: PickerFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "etf", label: "ETFs" },
  { value: "stock", label: "Stocks" },
  { value: "other", label: "Other" },
  { value: "local", label: "Local" },
];

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

export default function InstrumentPicker({ open, onClose, onSelect, excludeIds = [], title = "Add instrument" }: Props) {
  const theme = useTheme();
  const tokens = useAppTokens();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.trim());
  const [filter, setFilter] = useState<PickerFilter>("all");
  const [manualIsin, setManualIsin] = useState("");
  const [isinError, setIsinError] = useState<string | null>(null);
  const excluded = useMemo(() => new Set(excludeIds), [excludeIds]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setFilter("all");
      setManualIsin("");
      setIsinError(null);
    }
  }, [open]);

  const localQuery = useQuery({
    queryKey: ["instruments", "local", "all"],
    queryFn: () => listInstruments("", true),
    enabled: open,
    staleTime: 30_000,
  });

  const remoteQuery = useQuery({
    queryKey: ["instruments", "search", deferredQuery],
    queryFn: () => searchInstruments(deferredQuery),
    enabled: open && deferredQuery.length > 0,
    staleTime: 30_000,
    retry: false,
  });

  const addMutation = useMutation({
    mutationFn: (item: SearchItem) => addInstrument({ symbol: item.symbol, kind: item.kind, isin: item.isin }),
    onSuccess: (data) => {
      onSelect(data.instrument);
      onClose();
    },
  });

  const rawItems: SearchItem[] = useMemo(() => {
    if (deferredQuery.length > 0) {
      return (remoteQuery.data?.items ?? []).filter((it) => !it.instrumentId || !excluded.has(it.instrumentId));
    }
    return (localQuery.data?.items ?? [])
      .filter((instr) => !excluded.has(instr.id))
      .map((instr) => ({
        symbol: instr.symbol,
        name: instr.name,
        kind: instr.kind,
        exchange: instr.exchange,
        isin: instr.isin,
        source: "local" as const,
        instrumentId: instr.id,
        currency: instr.currency,
      }));
  }, [deferredQuery, remoteQuery.data, localQuery.data, excluded]);

  const items: SearchItem[] = useMemo(() => {
    switch (filter) {
      case "etf":
        return rawItems.filter((it) => it.kind === "etf");
      case "stock":
        return rawItems.filter((it) => it.kind === "stock");
      case "other":
        return rawItems.filter((it) => it.kind === "other");
      case "local":
        return rawItems.filter((it) => it.source === "local");
      default:
        return rawItems;
    }
  }, [rawItems, filter]);

  const loading = deferredQuery.length > 0 ? remoteQuery.isLoading : localQuery.isLoading;
  const error = deferredQuery.length > 0 ? remoteQuery.error : localQuery.error;
  const warnings = deferredQuery.length > 0 ? remoteQuery.data?.warnings ?? [] : [];
  const needsIsin = items.some((it) => it.source === "yahoo" && it.kind === "etf" && !it.isin);

  const selectItem = (item: SearchItem) => {
    if (item.source === "local" && item.instrumentId) {
      const kind = item.kind;
      onSelect({
        id: item.instrumentId,
        kind,
        symbol: item.symbol,
        name: item.name,
        currency: item.currency ?? "",
        exchange: item.exchange,
        isin: item.isin,
      });
      onClose();
      return;
    }
    if (addMutation.isPending) return;
    let isin = item.isin;
    if (item.kind === "etf" && !isin && manualIsin.trim()) {
      const typed = manualIsin.trim().toUpperCase();
      if (!ISIN_RE.test(typed)) {
        setIsinError("Enter a valid 12-character ISIN (for example IE00B4L5Y983) or clear the field.");
        return;
      }
      isin = typed;
    }
    setIsinError(null);
    addMutation.mutate({ ...item, isin });
  };

  return (
    <Dialog open={open} onClose={addMutation.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h6" component="div">
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
          Search by ticker, ETF name or 12-character ISIN. ISIN searches also check justETF, so European ETF listings and composition are found directly.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pb: 2 }}>
        <TextField
          autoFocus
          fullWidth
          placeholder="e.g. VWCE.DE, Apple, IE00B4L5Y983"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ mt: 1 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
        />

        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ mr: 0.25 }}>
            Show:
          </Typography>
          {FILTERS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              size="small"
              clickable
              onClick={() => setFilter(f.value)}
              color={filter === f.value ? "primary" : "default"}
              variant={filter === f.value ? "filled" : "outlined"}
              aria-pressed={filter === f.value}
            />
          ))}
        </Stack>

        {needsIsin ? (
          <TextField
            fullWidth
            label="Optional ISIN for this ETF"
            placeholder="e.g. IE00B4L5Y983"
            value={manualIsin}
            onChange={(e) => {
              setManualIsin(e.target.value.toUpperCase().replace(/\s+/g, ""));
              setIsinError(null);
            }}
            error={Boolean(isinError)}
            helperText={
              isinError ??
              "Yahoo ETF results do not include an ISIN. Add one here to load fund composition from justETF after adding; you can also add without it."
            }
            sx={{ mt: 1.5 }}
            slotProps={{ htmlInput: { maxLength: 12, spellCheck: false, autoCapitalize: "characters" } }}
          />
        ) : null}

        <Stack spacing={1.25} sx={{ mt: 2 }}>
          {warnings.map((w) => (
            <Alert key={w} severity="info" sx={{ borderRadius: 1 }}>
              {w}
            </Alert>
          ))}
          {addMutation.error ? <ErrorPanel title="Could not add instrument" error={addMutation.error} /> : null}
          {error ? <ErrorPanel title="Search failed" error={error} onRetry={() => (deferredQuery ? remoteQuery.refetch() : localQuery.refetch())} /> : null}
        </Stack>

        {loading ? (
          <InlineLoading label={deferredQuery ? "Searching market symbols…" : "Loading catalogue…"} />
        ) : items.length === 0 ? (
          <Box sx={{ py: 5, textAlign: "center" }}>
            {rawItems.length > 0 && filter !== "all" ? (
              <>
                <Typography color="text.secondary">No instruments match the “{FILTERS.find((f) => f.value === filter)?.label}” filter.</Typography>
                <Button size="small" onClick={() => setFilter("all")} sx={{ mt: 1 }}>
                  Show all results
                </Button>
              </>
            ) : (
              <>
                <Typography color="text.secondary">
                  {deferredQuery ? `No instruments found for “${deferredQuery}”.` : "No more instruments available in the catalogue."}
                </Typography>
                {deferredQuery ? (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                    Try a ticker with exchange suffix (for example VWCE.DE), an ETF name, or a 12-character ISIN.
                  </Typography>
                ) : null}
              </>
            )}
          </Box>
        ) : (
          <List
            disablePadding
            sx={{
              mt: 1.5,
              maxHeight: 380,
              overflowY: "auto",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1.25,
            }}
          >
            {items.map((item) => {
              const busy = addMutation.isPending && addMutation.variables?.symbol === item.symbol;
              return (
                <ListItemButton
                  key={`${item.source}-${item.symbol}-${item.isin ?? ""}`}
                  disabled={addMutation.isPending}
                  onClick={() => selectItem(item)}
                  sx={{
                    py: 1.25,
                    px: 2,
                    borderBottom: "1px solid",
                    borderColor: "divider",
                    "&:last-child": { borderBottom: 0 },
                    "&:hover": { bgcolor: alpha(theme.palette.primary.main, 0.05) },
                  }}
                >
                  <Box sx={{ mr: 1.5, display: "flex" }}>
                    {busy ? (
                      <CircularProgress size={22} />
                    ) : item.source !== "local" ? (
                      <AddCircleOutlineIcon color="primary" />
                    ) : (
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: 1,
                          bgcolor: item.kind === "cash" ? tokens.surfaceCash : alpha(theme.palette.primary.main, 0.1),
                          color: item.kind === "cash" ? "text.secondary" : "primary.main",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 11,
                          fontWeight: 800,
                        }}
                      >
                        {item.kind === "cash" ? "€" : item.kind === "etf" ? "E" : item.kind === "other" ? "O" : "S"}
                      </Box>
                    )}
                  </Box>
                  <ListItemText
                    primary={
                      <Typography component="span" sx={{ fontWeight: 700 }}>
                        {item.name}
                      </Typography>
                    }
                    secondary={
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.4 }}>
                        <Typography component="span" variant="body2" color="text.secondary" sx={{ fontWeight: 650 }}>
                          {item.symbol}
                        </Typography>
                        <Chip label={instrumentKindLabel(item.kind)} size="small" variant="outlined" />
                        {item.exchange ? <Typography variant="caption" color="text.secondary">{item.exchange}</Typography> : null}
                        {item.currency ? <Typography variant="caption" color="text.secondary">{item.currency}</Typography> : null}
                        {item.isin ? <Typography variant="caption" color="text.secondary">{item.isin}</Typography> : null}
                        {item.source !== "local" ? (
                          <Chip
                            label={item.source === "justetf" ? "justETF · fetch on add" : "Yahoo · fetch on add"}
                            size="small"
                            color="primary"
                            variant="outlined"
                          />
                        ) : null}
                      </Stack>
                    }
                  />
                </ListItemButton>
              );
            })}
          </List>
        )}
        {deferredQuery && addMutation.isPending ? (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
            Downloading price history, FX rates and fund composition. This can take a few seconds…
          </Typography>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
