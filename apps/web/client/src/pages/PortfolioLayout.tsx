import { useEffect, useState } from "react";
import { Box, Button, Chip, Skeleton, Stack, Tab, Tabs, Typography } from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import { Link as RouterLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchPortfolio } from "../api";
import type { Portfolio } from "../types";
import { fmtMoney } from "../format";
import { ErrorPanel, NotFoundPanel } from "../components/Feedback";
import PortfolioSettingsDialog from "./dashboard/PortfolioSettingsDialog";

export interface PortfolioOutletContext {
  portfolio: Portfolio;
  refetchPortfolio: () => void;
  openSettings: () => void;
}

export function usePortfolioOutlet() {
  return useOutletContext<PortfolioOutletContext>();
}

const TABS = [
  { label: "Overview", suffix: "" },
  { label: "Performance", suffix: "/performance" },
  { label: "Exposure", suffix: "/exposure" },
  { label: "Rebalance", suffix: "/rebalance" },
  { label: "Holdings", suffix: "/holdings" },
  { label: "Savings target", suffix: "/savings-target" },
];

export default function PortfolioLayout() {
  const { id = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const query = useQuery({
    queryKey: ["portfolio", id],
    queryFn: () => fetchPortfolio(id),
    enabled: Boolean(id),
    retry: false,
  });

  useEffect(() => {
    setSettingsOpen(false);
  }, [id]);

  if (query.isLoading) {
    return (
      <Box className="page-enter">
        <Skeleton variant="rounded" height={42} width={180} sx={{ borderRadius: 1, mb: 2 }} />
        <Skeleton variant="text" width="45%" height={54} />
        <Skeleton variant="text" width="32%" height={24} />
        <Skeleton variant="rounded" height={340} sx={{ borderRadius: 1.5, mt: 3 }} />
      </Box>
    );
  }
  if (query.isError) {
    const status = (query.error as { status?: number } | null)?.status;
    if (status === 404) {
      return <NotFoundPanel title="Portfolio not found" description="It may have been deleted, or the link is incorrect." />;
    }
    return <ErrorPanel title="Could not load portfolio" error={query.error} onRetry={() => query.refetch()} />;
  }
  const portfolio = query.data;
  if (!portfolio) return <NotFoundPanel title="Portfolio not found" />;

  const activeTab = location.pathname.endsWith("/performance")
    ? 1
    : location.pathname.endsWith("/exposure")
      ? 2
      : location.pathname.endsWith("/rebalance")
        ? 3
        : location.pathname.endsWith("/holdings")
          ? 4
          : location.pathname.endsWith("/savings-target")
            ? 5
            : 0;

  return (
    <Box className="page-enter">
      <Button
        component={RouterLink}
        to="/portfolios"
        size="small"
        startIcon={<ArrowBackRoundedIcon />}
        sx={{ ml: -0.75, mb: 1.25, color: "text.secondary" }}
      >
        All portfolios
      </Button>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        alignItems={{ xs: "flex-start", sm: "center" }}
        justifyContent="space-between"
        sx={{ mb: 1 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h4" component="h1" sx={{ fontSize: { xs: "1.65rem", md: "2rem" }, overflowWrap: "anywhere" }}>
              {portfolio.name}
            </Typography>
            <Chip label={portfolio.baseCurrency} size="small" color="primary" variant="outlined" />
          </Stack>
          <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5 }}>
            {portfolio.holdings.length} holdings · start {fmtMoney(portfolio.initialCapital, portfolio.baseCurrency)} · target{" "}
            {portfolio.targetAmount > 0 ? fmtMoney(portfolio.targetAmount, portfolio.baseCurrency) : "not set"} in {portfolio.targetYears} years
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<TuneRoundedIcon />}
          onClick={() => setSettingsOpen(true)}
          sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
        >
          Portfolio settings
        </Button>
      </Stack>
      <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mb: 3 }}>
        <Tabs
          value={activeTab}
          onChange={(_, value: number) => navigate(`/portfolios/${id}${TABS[value].suffix}`)}
          variant="scrollable"
          allowScrollButtonsMobile
        >
          {TABS.map((t) => (
            <Tab key={t.label} label={t.label} />
          ))}
        </Tabs>
      </Box>
      <Outlet
        context={
          {
            portfolio,
            refetchPortfolio: () => void query.refetch(),
            openSettings: () => setSettingsOpen(true),
          } satisfies PortfolioOutletContext
        }
      />
      <PortfolioSettingsDialog portfolio={portfolio} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </Box>
  );
}
