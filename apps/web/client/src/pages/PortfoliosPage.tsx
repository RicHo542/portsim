import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CompareArrowsRoundedIcon from "@mui/icons-material/CompareArrowsRounded";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import { alpha, useTheme } from "@mui/material/styles";
import {
  deletePortfolio,
  duplicatePortfolio,
  fetchPortfolios,
  updatePortfolioMeta,
} from "../api";
import type { Portfolio } from "../types";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorPanel } from "../components/Feedback";
import PortfolioCard from "./portfolios/PortfolioCard";
import CreatePortfolioDialog from "./portfolios/CreatePortfolioDialog";
import TagDialog from "./portfolios/TagDialog";

const MAX_COMPARE = 4;

type SortKey = "favorites" | "updated" | "name" | "start";

export default function PortfoliosPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Portfolio | null>(null);
  const [tagTarget, setTagTarget] = useState<Portfolio | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("favorites");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const query = useQuery({ queryKey: ["portfolios"], queryFn: fetchPortfolios });
  const replaceCachedPortfolio = (updated: Portfolio) => {
    queryClient.setQueryData<{ items: Portfolio[] }>(["portfolios"], (old) =>
      old ? { items: old.items.map((p) => (p.id === updated.id ? updated : p)) } : old,
    );
  };
  const favoriteMutation = useMutation({
    mutationFn: (p: Portfolio) => updatePortfolioMeta(p.id, { favorite: !p.favorite }),
    onSuccess: (updated) => replaceCachedPortfolio(updated),
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not update favourites"),
  });
  const tagMutation = useMutation({
    mutationFn: (args: { id: string; tags: string[] }) => updatePortfolioMeta(args.id, { tags: args.tags }),
    onSuccess: (updated) => {
      replaceCachedPortfolio(updated);
      setTagTarget(null);
    },
  });
  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicatePortfolio(id),
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ["portfolios"] });
      navigate(`/portfolios/${p.id}`);
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not duplicate portfolio"),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePortfolio(id),
    onSuccess: (_data, id) => {
      setSelected((s) => s.filter((x) => x !== id));
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["portfolios"] });
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not delete portfolio"),
  });

  const portfolios = query.data?.items ?? [];
  const toggle = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  };

  const visiblePortfolios = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = portfolios.filter((p) => {
      if (favoritesOnly && !p.favorite) return false;
      if (!needle) return true;
      if (p.name.toLowerCase().includes(needle)) return true;
      if (p.tags.some((t) => t.toLowerCase().includes(needle))) return true;
      return p.holdings.some(
        (h) => h.instrument.symbol.toLowerCase().includes(needle) || h.instrument.name.toLowerCase().includes(needle),
      );
    });
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sort) {
        case "favorites":
          if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
        case "name":
          return a.name.localeCompare(b.name);
        case "start":
          return b.initialCapital - a.initialCapital;
        default:
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      }
    });
    return sorted;
  }, [portfolios, search, sort, favoritesOnly]);

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Workspace"
        title="Portfolios"
        subtitle="Build weighted ETF and stock portfolios, test them against history, and steer them toward a savings target."
        actions={
          <>
            {selected.length >= 2 ? (
              <Button
                variant="outlined"
                startIcon={<CompareArrowsRoundedIcon />}
                onClick={() => navigate(`/compare?ids=${selected.join(",")}`)}
              >
                Compare {selected.length}
              </Button>
            ) : null}
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setCreateOpen(true)}>
              New portfolio
            </Button>
          </>
        }
      />

      {actionError ? (
        <Alert severity="error" sx={{ mb: 2.5, borderRadius: 1.25 }} onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      ) : null}

      {selected.length > 0 ? (
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          alignItems={{ xs: "flex-start", sm: "center" }}
          justifyContent="space-between"
          sx={{
            mb: 2.5,
            px: 2,
            py: 1.25,
            borderRadius: 1.25,
            bgcolor: alpha(theme.palette.primary.main, 0.06),
            border: `1px solid ${alpha(theme.palette.primary.main, 0.16)}`,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {selected.length} of {MAX_COMPARE} portfolios selected for comparison
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setSelected([])}>
              Clear
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<CompareArrowsRoundedIcon />}
              disabled={selected.length < 2}
              onClick={() => navigate(`/compare?ids=${selected.join(",")}`)}
            >
              Compare
            </Button>
          </Stack>
        </Stack>
      ) : null}

      {!query.isLoading && !query.isError && portfolios.length > 0 ? (
        <Paper sx={{ p: 1.5, mb: 2.5, borderRadius: 1.5, display: "flex", gap: 1.25, alignItems: "center", flexWrap: "wrap" }}>
          <TextField
            placeholder="Search name, tag, ticker or holding…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: "1 1 240px", maxWidth: { sm: 380 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} sx={{ minWidth: 195 }}>
            <MenuItem value="favorites">Favorites first</MenuItem>
            <MenuItem value="updated">Recently updated</MenuItem>
            <MenuItem value="name">Name (A–Z)</MenuItem>
            <MenuItem value="start">Starting value (high → low)</MenuItem>
          </TextField>
          <Chip
            icon={<StarRoundedIcon />}
            label="Favorites only"
            clickable
            onClick={() => setFavoritesOnly((v) => !v)}
            color={favoritesOnly ? "warning" : "default"}
            variant={favoritesOnly ? "filled" : "outlined"}
            aria-pressed={favoritesOnly}
          />
          <Typography variant="caption" color="text.secondary" sx={{ ml: "auto" }}>
            Showing {visiblePortfolios.length} of {portfolios.length}
          </Typography>
        </Paper>
      ) : null}

      {query.isLoading ? (
        <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", xl: "repeat(3, 1fr)" } }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={330} sx={{ borderRadius: 1.5 }} />
          ))}
        </Box>
      ) : query.isError ? (
        <ErrorPanel title="Could not load portfolios" error={query.error} onRetry={() => query.refetch()} />
      ) : portfolios.length === 0 ? (
        <EmptyState
          icon={<AccountBalanceWalletOutlinedIcon />}
          title="No portfolios yet"
          description="Create your first portfolio. It starts in cash, then you can add ETFs and stocks directly on the dashboard."
          action={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setCreateOpen(true)}>
              Create portfolio
            </Button>
          }
        />
      ) : visiblePortfolios.length === 0 ? (
        <EmptyState
          icon={<SearchRoundedIcon />}
          title="No portfolios match"
          description="Try a different search, clear the favourites filter, or change the sorting."
          action={
            <Button
              variant="outlined"
              onClick={() => {
                setSearch("");
                setFavoritesOnly(false);
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" } }}>
          {visiblePortfolios.map((p) => (
            <PortfolioCard
              key={p.id}
              portfolio={p}
              selected={selected.includes(p.id)}
              selectionDisabled={selected.length >= MAX_COMPARE}
              onToggle={() => toggle(p.id)}
              onToggleFavorite={() => favoriteMutation.mutate(p)}
              onEditTags={() => setTagTarget(p)}
              onDuplicate={() => duplicateMutation.mutate(p.id)}
              onDelete={() => setDeleteTarget(p)}
              duplicating={duplicateMutation.isPending && duplicateMutation.variables === p.id}
              favoriteBusy={favoriteMutation.isPending && favoriteMutation.variables?.id === p.id}
            />
          ))}
        </Box>
      )}

      <CreatePortfolioDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(p) => {
          setCreateOpen(false);
          queryClient.invalidateQueries({ queryKey: ["portfolios"] });
          navigate(`/portfolios/${p.id}`);
        }}
      />

      <TagDialog
        portfolio={tagTarget}
        onClose={() => {
          setTagTarget(null);
          tagMutation.reset();
        }}
        onSave={(tags) => {
          if (tagTarget) tagMutation.mutate({ id: tagTarget.id, tags });
        }}
        pending={tagMutation.isPending}
        error={tagMutation.error instanceof Error ? tagMutation.error.message : null}
      />

      <Dialog open={deleteTarget !== null} onClose={() => (deleteMutation.isPending ? undefined : setDeleteTarget(null))} maxWidth="xs" fullWidth>
        <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            This permanently removes the saved portfolio and its rebalancing rules. Price history and instruments are kept.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleteMutation.isPending}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
          >
            {deleteMutation.isPending ? "Deleting…" : "Delete portfolio"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
