import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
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
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import { addInstrument, deleteInstrument, fetchDataStatus, importComposition, refreshAllData, refreshInstrument } from "../api";
import type { DataStatusItem, ISINUpdateResult } from "../types";
import { fmtDate, fmtDateTime, fmtPct, instrumentKindLabel } from "../format";
import { useAppTokens } from "../theme";
import PageHeader from "../components/PageHeader";
import { ErrorPanel, WarningsAlert } from "../components/Feedback";
import DataRow from "./data/DataRow";
import DeleteInstrumentDialog from "./data/DeleteInstrumentDialog";
import EditInstrumentDialog from "./data/EditInstrumentDialog";

const CSV_SAMPLE = `dimension,label,weight,isin
country,United States,70.5,
country,Japan,5.7,
country,Other,23.8,
sector,Technology,25.1,
sector,Other,74.9,
company,Apple,5.62,US0378331005
company,NVIDIA Corp.,5.23,US67066G1040`;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error";
}

export default function DataPage() {
  const tokens = useAppTokens();
  const queryClient = useQueryClient();
  const [symbol, setSymbol] = useState("");
  const [kind, setKind] = useState("");
  const [isin, setIsin] = useState("");
  const [name, setName] = useState("");
  const [addNotice, setAddNotice] = useState<{ warnings: string[]; label: string } | null>(null);
  const [refreshNotices, setRefreshNotices] = useState<string[]>([]);
  const [editNotice, setEditNotice] = useState<{ warnings: string[]; label: string } | null>(null);
  const [editingItem, setEditingItem] = useState<DataStatusItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DataStatusItem | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [importEtf, setImportEtf] = useState("");
  const [importAsOf, setImportAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [csv, setCsv] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const statusQuery = useQuery({ queryKey: ["data", "status"], queryFn: fetchDataStatus, retry: false });

  const invalidateData = () => {
    void queryClient.invalidateQueries({ queryKey: ["data", "status"] });
    void queryClient.invalidateQueries({ queryKey: ["instruments"] });
    void queryClient.invalidateQueries({ queryKey: ["exposure"] });
    void queryClient.invalidateQueries({ queryKey: ["policy"] });
    void queryClient.invalidateQueries({ queryKey: ["performance"] });
    void queryClient.invalidateQueries({ queryKey: ["projection"] });
    void queryClient.invalidateQueries({ queryKey: ["rebalance-check"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation"] });
    void queryClient.invalidateQueries({ queryKey: ["compare"] });
  };

  const addMutation = useMutation({
    mutationFn: () =>
      addInstrument({
        symbol: symbol.trim(),
        kind: kind || undefined,
        isin: isin.trim() || undefined,
        name: name.trim() || undefined,
      }),
    onSuccess: (data) => {
      setAddNotice({ label: `${data.instrument.symbol} — ${data.instrument.name}`, warnings: data.warnings });
      setSymbol("");
      setIsin("");
      setName("");
      setKind("");
      invalidateData();
    },
  });

  const refreshAllMutation = useMutation({
    mutationFn: refreshAllData,
    onSuccess: (data) => {
      setRefreshNotices(data.warnings);
      invalidateData();
    },
  });

  const refreshOneMutation = useMutation({
    mutationFn: (id: string) => refreshInstrument(id),
    onSuccess: (data, id) => {
      const sym = statusQuery.data?.instruments.find((i) => i.instrument.id === id)?.instrument.symbol ?? "Instrument";
      setRefreshNotices(data.warnings.map((w) => `${sym}: ${w}`));
      invalidateData();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (item: DataStatusItem) => deleteInstrument(item.instrument.id),
    onSuccess: (_, item) => {
      setDeleteTarget(null);
      setDeleteNotice(`Deleted ${item.instrument.symbol} — ${item.instrument.name} and its stored data.`);
      if (importEtf === item.instrument.id) setImportEtf("");
      invalidateData();
    },
  });

  const importMutation = useMutation({
    mutationFn: () => importComposition({ instrumentId: importEtf, asOfDate: importAsOf, csv }),
    onSuccess: () => {
      setImportNotice("Composition snapshot imported. Exposure pages now use it.");
      setCsv("");
      invalidateData();
    },
  });

  const items = statusQuery.data?.instruments ?? [];
  const instruments = useMemo(() => items.filter((i) => i.instrument.kind !== "cash"), [items]);
  const etfs = useMemo(() => instruments.filter((i) => i.instrument.kind === "etf"), [instruments]);
  const selectedEtf = etfs.find((i) => i.instrument.id === importEtf);

  if (statusQuery.isLoading) {
    return (
      <Box className="page-enter">
        <PageHeader eyebrow="Providers" title="Market data" subtitle="Loading data catalogue…" />
        <Stack spacing={2.5}>
          <Skeleton variant="rounded" height={210} sx={{ borderRadius: 1.5 }} />
          <Skeleton variant="rounded" height={360} sx={{ borderRadius: 1.5 }} />
        </Stack>
      </Box>
    );
  }
  if (statusQuery.isError) {
    return (
      <Box className="page-enter">
        <PageHeader eyebrow="Providers" title="Market data" />
        <ErrorPanel title="Could not load data status" error={statusQuery.error} onRetry={() => statusQuery.refetch()} />
      </Box>
    );
  }

  const handleEditSaved = (result: ISINUpdateResult) => {
    setEditingItem(null);
    setEditNotice({
      label: `${result.instrument.symbol} — ISIN ${result.instrument.isin}`,
      warnings: result.warnings,
    });
    invalidateData();
  };

  const addError = addMutation.error ? errorMessage(addMutation.error) : null;
  const refreshError = refreshAllMutation.error ? errorMessage(refreshAllMutation.error) : refreshOneMutation.error ? errorMessage(refreshOneMutation.error) : null;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Providers"
        title="Market data"
        subtitle="Manage the instrument universe, refresh prices and FX from Yahoo Finance, and keep ETF composition snapshots from justETF or CSV up to date."
        actions={
          <Button
            variant="outlined"
            startIcon={refreshAllMutation.isPending ? <CircularProgress size={16} /> : <RefreshRoundedIcon />}
            onClick={() => {
              setRefreshNotices([]);
              refreshAllMutation.mutate();
            }}
            disabled={refreshAllMutation.isPending || refreshOneMutation.isPending}
          >
            {refreshAllMutation.isPending ? "Refreshing all…" : "Refresh all data"}
          </Button>
        }
      />

      <Stack spacing={2.5}>
        {addNotice ? (
          <Alert severity={addNotice.warnings.length > 0 ? "warning" : "success"} sx={{ borderRadius: 1.25 }} onClose={() => setAddNotice(null)}>
            <b>Added {addNotice.label}.</b> Price history was stored
            {addNotice.warnings.length > 0 ? " with these notes:" : " with FX and profile/composition data where available."}
            {addNotice.warnings.length > 0 ? (
              <Box component="ul" sx={{ m: "6px 0 0", pl: 2.2 }}>
                {addNotice.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </Box>
            ) : null}
          </Alert>
        ) : null}
        {editNotice ? (
          <Alert
            severity={editNotice.warnings.length > 0 ? "warning" : "success"}
            sx={{ borderRadius: 1.25 }}
            onClose={() => setEditNotice(null)}
          >
            <b>Saved {editNotice.label}.</b>{" "}
            {editNotice.warnings.length > 0 ? "Notes:" : "Instrument metadata updated and composition loaded where available."}
            {editNotice.warnings.length > 0 ? (
              <Box component="ul" sx={{ m: "6px 0 0", pl: 2.2 }}>
                {editNotice.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </Box>
            ) : null}
          </Alert>
        ) : null}
        {deleteNotice ? (
          <Alert severity="success" sx={{ borderRadius: 1.25 }} onClose={() => setDeleteNotice(null)}>
            {deleteNotice}
          </Alert>
        ) : null}
        {refreshError ? <Alert severity="error" sx={{ borderRadius: 1.25 }}>{refreshError}</Alert> : null}
        {refreshNotices.length > 0 ? (
          <Alert severity="warning" sx={{ borderRadius: 1.25 }} onClose={() => setRefreshNotices([])}>
            <b>Refresh finished with notes.</b>
            <Box component="ul" sx={{ m: "6px 0 0", pl: 2.2 }}>
              {refreshNotices.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </Box>
          </Alert>
        ) : null}
        {refreshAllMutation.isSuccess && refreshNotices.length === 0 ? (
          <Alert severity="success" sx={{ borderRadius: 1.25 }} onClose={() => refreshAllMutation.reset()}>
            All instruments were refreshed.
          </Alert>
        ) : null}
        <WarningsAlert warnings={statusQuery.data?.warnings} severity="info" />

        <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.15fr) minmax(0, 0.85fr)" } }}>
          <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
            <Typography variant="h6" component="h2">
              Add an instrument
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, mb: 2 }}>
              Enter a Yahoo Finance ticker (include the exchange suffix for non-US listings, e.g. VWCE.DE or IWDA.AS) or an ISIN. For ETFs without an
              ISIN, Portsim tries to resolve the fund on justETF from the ticker; you can also add or correct an ISIN later with the edit action on a data row.
            </Typography>
            <Box sx={{ display: "grid", gap: 1.75, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" } }}>
              <TextField label="Ticker" placeholder="e.g. VWCE.DE" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} autoFocus />
              <TextField select label="Type" value={kind} onChange={(e) => setKind(e.target.value)} helperText="Auto uses the provider classification.">
                <MenuItem value="">Auto-detect</MenuItem>
                <MenuItem value="etf">ETF</MenuItem>
                <MenuItem value="stock">Stock</MenuItem>
                <MenuItem value="other">Other / ETC</MenuItem>
              </TextField>
              <TextField label="ISIN (optional)" placeholder="e.g. IE00BK5BQT80" value={isin} onChange={(e) => setIsin(e.target.value.toUpperCase())} />
              <TextField label="Display name (optional)" placeholder="Defaults to provider name" value={name} onChange={(e) => setName(e.target.value)} />
            </Box>
            {addError ? (
              <Alert severity="error" sx={{ mt: 1.75, borderRadius: 1.25 }}>
                {addError}
              </Alert>
            ) : null}
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 2 }}>
              <Button
                variant="contained"
                startIcon={addMutation.isPending ? <CircularProgress size={16} color="inherit" /> : <AddRoundedIcon />}
                disabled={addMutation.isPending || !symbol.trim()}
                onClick={() => {
                  setAddNotice(null);
                  addMutation.mutate();
                }}
                sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
              >
                {addMutation.isPending ? "Fetching history…" : "Add & fetch data"}
              </Button>
              <Typography variant="caption" color="text.secondary">
                Downloads up to 20 years of daily prices, FX pairs and available fund composition.
              </Typography>
            </Stack>
          </Paper>

          <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5, background: tokens.infoCardGradient }}>
            <Typography variant="h6" component="h2">
              How the data works
            </Typography>
            <Stack spacing={1.4} sx={{ mt: 1.5 }}>
              {[
                ["Prices & FX", "Yahoo Finance daily charts are stored locally. Adjustments make total return include distributions where the provider replaces the series. Latest quotes can be delayed or previous-close."],
                ["ETF composition", "justETF public profiles supply countries, sectors and the top 10 holdings with an as-of date. Portsim resolves an ETF's ISIN from justETF by ticker when needed, and the edit action on each row lets you add or verify an ISIN manually. Pages are validated before saving; a failed refresh keeps the last good snapshot and reports its as-of date. Company look-through is deliberately shown as partial coverage."],
                ["Missing coverage", "If automated composition is incomplete, import a CSV snapshot below. Unclassified weights are never hidden or renormalised away."],
                ["Refresh cadence", "History is fetched when an instrument is added and refreshed on demand here. Nothing is streamed in the background; timestamps show how fresh every view is."],
              ].map(([title, text]) => (
                <Box key={title}>
                  <Typography sx={{ fontWeight: 700, fontSize: "0.88rem" }}>{title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {text}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Paper>
        </Box>

        <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "baseline" }} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h6" component="h2">
                Instruments &amp; coverage
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {instruments.length} market instruments and {items.length - instruments.length} cash lines. Cash lines are created automatically per supported currency.
              </Typography>
            </Box>
          </Stack>
          <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 900 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Instrument</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Ccy</TableCell>
                  <TableCell>Price history</TableCell>
                  <TableCell>Last fetched</TableCell>
                  <TableCell>ETF composition</TableCell>
                  <TableCell align="right" sx={{ width: 118 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {instruments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
                        No instruments yet. Add one above or refresh the page if the demo seed is still running.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  instruments.map((item) => (
                    <DataRow
                      key={item.instrument.id}
                      item={item}
                      refreshing={refreshOneMutation.isPending && refreshOneMutation.variables === item.instrument.id}
                      deleting={deleteMutation.isPending && deleteMutation.variables?.instrument.id === item.instrument.id}
                      onRefresh={() => {
                        setRefreshNotices([]);
                        refreshOneMutation.mutate(item.instrument.id);
                      }}
                      onEdit={() => setEditingItem(item)}
                      onDelete={() => {
                        deleteMutation.reset();
                        setDeleteTarget(item);
                      }}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>

        <Paper sx={{ p: { xs: 2, md: 2.75 }, borderRadius: 1.5 }}>
          <Typography variant="h6" component="h2">
            Import ETF composition (CSV)
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, mb: 2, maxWidth: 840 }}>
            Use this when justETF is unavailable or you have a fuller holdings file. Weights are percentages of the fund. Supported dimensions are{" "}
            <code>country</code>, <code>sector</code> and <code>company</code>; the optional fourth column holds a company ISIN. Use labels such as{" "}
            <code>Other</code> for residual buckets — they are treated as unclassified rather than as a real country or sector.
          </Typography>
          {importNotice ? (
            <Alert severity="success" sx={{ mb: 2, borderRadius: 1.25 }} onClose={() => setImportNotice(null)}>
              {importNotice}
            </Alert>
          ) : null}
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 0.9fr) minmax(0, 1.1fr)" } }}>
            <Stack spacing={1.75}>
              <TextField select label="ETF" value={importEtf} onChange={(e) => setImportEtf(e.target.value)} helperText={etfs.length === 0 ? "No ETFs in the catalogue yet." : "The snapshot replaces nothing; it becomes the latest snapshot."} fullWidth>
                {etfs.map((e) => (
                  <MenuItem key={e.instrument.id} value={e.instrument.id}>
                    {e.instrument.symbol} — {e.instrument.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                type="date"
                label="Data as of"
                value={importAsOf}
                onChange={(e) => setImportAsOf(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                fullWidth
              />
              {selectedEtf?.snapshotDate ? (
                <Alert severity="info" sx={{ borderRadius: 1.25 }}>
                  Latest snapshot for {selectedEtf.instrument.symbol}: as of {fmtDate(selectedEtf.snapshotDate)}, holdings coverage{" "}
                  {selectedEtf.snapshotCoverage != null ? fmtPct(selectedEtf.snapshotCoverage, 1) : "—"}.
                </Alert>
              ) : null}
            </Stack>
            <Stack spacing={1}>
              <TextField
                label="CSV rows"
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                multiline
                minRows={9}
                placeholder={CSV_SAMPLE}
                sx={{ "& textarea": { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: "0.8rem", lineHeight: 1.55 } }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                Example: dimension,label,weight,isin. Weight values are percentages (5.62 = 5.62%).
              </Typography>
              {importMutation.error ? (
                <Alert severity="error" sx={{ borderRadius: 1.25 }}>
                  {errorMessage(importMutation.error)}
                </Alert>
              ) : null}
              <Box>
                <Button
                  variant="contained"
                  startIcon={importMutation.isPending ? <CircularProgress size={16} color="inherit" /> : <UploadFileRoundedIcon />}
                  disabled={importMutation.isPending || !importEtf || !csv.trim()}
                  onClick={() => {
                    setImportNotice(null);
                    importMutation.mutate();
                  }}
                >
                  {importMutation.isPending ? "Importing…" : "Import snapshot"}
                </Button>
              </Box>
            </Stack>
          </Box>
        </Paper>
      </Stack>
      <EditInstrumentDialog
        key={editingItem?.instrument.id ?? "closed"}
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={handleEditSaved}
      />
      <DeleteInstrumentDialog
        item={deleteTarget}
        pending={deleteMutation.isPending}
        error={deleteMutation.error ? errorMessage(deleteMutation.error) : null}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeleteTarget(null);
          deleteMutation.reset();
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </Box>
  );
}
