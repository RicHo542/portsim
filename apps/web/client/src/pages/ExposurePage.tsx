import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import StorageRoundedIcon from "@mui/icons-material/StorageRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import CategoryOutlinedIcon from "@mui/icons-material/CategoryOutlined";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import { alpha, useTheme } from "@mui/material/styles";
import { fetchExposureComparison } from "../api";
import type { ConstraintEvaluation } from "../types";
import { fmtDate, fmtPct, fmtWeightPct } from "../format";
import { useAppTokens } from "../theme";
import { usePortfolioOutlet } from "./PortfolioLayout";
import StatCard from "../components/StatCard";
import { ErrorPanel, LoadingBlock, WarningsAlert } from "../components/Feedback";
import DetailAccordion from "./exposure/DetailAccordion";
import ExposureMapCard from "./exposure/ExposureMapCard";
import GuardrailComparisonTable from "./exposure/GuardrailComparisonTable";
import { BarList, ContributorChips, CoverageChip, dimensionLabel } from "./exposure/ExposureRows";

export default function ExposurePage() {
  const theme = useTheme();
  const tokens = useAppTokens();
  const { portfolio } = usePortfolioOutlet();
  const query = useQuery({
    queryKey: ["exposure-comparison", portfolio.id, portfolio.revision],
    queryFn: () => fetchExposureComparison(portfolio.id),
    retry: false,
  });
  const [openDetail, setOpenDetail] = useState<string | false>(false);

  const comparison = query.data;
  const data = comparison?.current;
  const targetDimensions = comparison?.target?.dimensions;

  if (query.isLoading) return <LoadingBlock lines={5} height={220} />;
  if (query.isError) return <ErrorPanel title="Could not load exposure" error={query.error} onRetry={() => query.refetch()} />;
  if (!data) return null;

  const dims = data.dimensions;
  const snapshots = data.snapshots;
  const allWarnings = Array.from(new Set([...(data.warnings ?? []), ...(comparison?.warnings ?? [])]));
  const toggleDetail = (rowId: string, expanded: boolean) => setOpenDetail(expanded ? rowId : false);

  const currentGuardrails = comparison?.currentGuardrails ?? [];
  const targetGuardrails = comparison?.targetGuardrails ?? [];
  const guardrailRows = targetGuardrails.length ? targetGuardrails : currentGuardrails;
  const allGuardrailChecks = [...targetGuardrails, ...currentGuardrails];
  const guardrailViolations = allGuardrailChecks.filter((g) => g.status === "violation").length;
  const guardrailUnverified = allGuardrailChecks.filter((g) => g.status === "unverified").length;
  const guardrailBadge =
    guardrailViolations > 0 ? (
      <Chip label={`${guardrailViolations} violation${guardrailViolations === 1 ? "" : "s"}`} size="small" color="error" />
    ) : guardrailUnverified > 0 ? (
      <Chip label={`${guardrailUnverified} unverified`} size="small" color="warning" variant="outlined" />
    ) : (
      <Chip label="All pass" size="small" color="success" variant="outlined" />
    );

  const companies = dims.company;

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h6" component="h2">
          Look-through exposure
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3, maxWidth: 820 }}>
          What the portfolio actually owns beneath the wrapper: direct stocks plus each ETF's countries, regions, sectors and top company holdings.
          Coverage is measured against invested assets; cash is shown separately.
        </Typography>
      </Box>

      <WarningsAlert warnings={allWarnings} severity="info" />

      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" } }}>
        {(["region", "country", "sector", "company"] as const).map((key) => {
          const d = dims[key];
          return (
            <StatCard
              key={key}
              label={`${dimensionLabel(key)} coverage`}
              value={fmtPct(d.coverage, 0)}
              hint={
                d.unknownWeight > 0.0005
                  ? `${fmtWeightPct(d.unknownWeight, 1)} of portfolio unclassified`
                  : `${d.rows.length} classified ${d.rows.length === 1 ? "group" : "groups"}`
              }
              tone={key === "company" && d.coverage < 0.7 ? "accent" : d.coverage >= 0.95 ? "positive" : "default"}
              tip="Coverage is classified exposure divided by invested assets for this dimension. Unclassified weight includes cash and residual “Other” buckets and is shown as a share of the total portfolio. Company exposure uses ETF top holdings only."
            />
          );
        })}
      </Box>

      <ExposureMapCard current={dims} target={targetDimensions} />

      <Box>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={0.5} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "baseline" }} sx={{ mb: 1.25, px: 0.25 }}>
          <Box>
            <Typography variant="h6" component="h2">
              Detailed breakdowns
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              Expand a row to inspect the full list. Only one detail view is open at a time.
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            {fmtWeightPct(data.investedWeight, 0)} invested · {fmtWeightPct(data.cashWeight, 0)} cash
          </Typography>
        </Stack>

        <Stack spacing={1.25}>
          <DetailAccordion
            rowId="region"
            openRow={openDetail}
            onToggle={toggleDetail}
            icon={<PublicRoundedIcon />}
            title="Regions"
            subtitle="Broad geographic split of invested assets, ranked by look-through weight."
            badge={<CoverageChip dim={dims.region} label="Regions" />}
            summary={`${dims.region.rows.length} groups${dims.region.unknownWeight > 0.0005 ? ` · ${fmtWeightPct(dims.region.unknownWeight, 1)} not classified` : ""}`}
          >
            <BarList dim={dims.region} emptyText="No regional exposure data yet." />
          </DetailAccordion>

          <DetailAccordion
            rowId="country"
            openRow={openDetail}
            onToggle={toggleDetail}
            icon={<FlagOutlinedIcon />}
            title="Countries"
            subtitle="Look-through country weights, largest first, from direct stocks and ETF composition."
            badge={<CoverageChip dim={dims.country} label="Countries" />}
            summary={`${dims.country.rows.length} countries${dims.country.unknownWeight > 0.0005 ? ` · ${fmtWeightPct(dims.country.unknownWeight, 1)} not classified` : ""}`}
          >
            <BarList dim={dims.country} emptyText="No country exposure data yet." />
          </DetailAccordion>

          <DetailAccordion
            rowId="sector"
            openRow={openDetail}
            onToggle={toggleDetail}
            icon={<CategoryOutlinedIcon />}
            title="Sectors"
            subtitle="Company sectors from ETF composition and direct stock profiles."
            badge={<CoverageChip dim={dims.sector} label="Sectors" />}
            summary={`${dims.sector.rows.length} sectors${dims.sector.unknownWeight > 0.0005 ? ` · ${fmtWeightPct(dims.sector.unknownWeight, 1)} not classified` : ""}`}
          >
            <BarList dim={dims.sector} emptyText="No sector exposure data yet." />
          </DetailAccordion>

          <DetailAccordion
            rowId="company"
            openRow={openDetail}
            onToggle={toggleDetail}
            icon={<BusinessOutlinedIcon />}
            title="Companies"
            subtitle="Direct stocks in full plus the top holdings disclosed by each ETF."
            badge={
              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                <CoverageChip dim={companies} label="Companies" />
                {companies.unknownWeight > 0.0005 ? (
                  <Chip label={`${fmtWeightPct(companies.unknownWeight, 1)} not covered`} size="small" color="warning" variant="outlined" sx={{ height: 24, fontSize: "0.72rem" }} />
                ) : null}
              </Stack>
            }
            summary={`${companies.rows.length} companies`}
          >
            {companies.rows.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
                No company exposure data yet.
              </Typography>
            ) : (
              <>
                <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, overflowX: "auto" }}>
                  <Table size="small" sx={{ minWidth: 680 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ width: 46 }}>#</TableCell>
                        <TableCell>Company</TableCell>
                        <TableCell sx={{ minWidth: 220 }}>Portfolio weight</TableCell>
                        <TableCell>Held via</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {companies.rows.slice(0, 25).map((row, i) => (
                        <TableRow key={row.label} hover>
                          <TableCell className="tabular" sx={{ color: "text.secondary" }}>
                            {i + 1}
                          </TableCell>
                          <TableCell>
                            <Typography sx={{ fontWeight: 650, fontSize: "0.88rem" }}>{row.label}</Typography>
                          </TableCell>
                          <TableCell>
                            <Stack direction="row" spacing={1.25} alignItems="center">
                              <LinearProgress
                                variant="determinate"
                                value={Math.min(100, row.weight * 100 * 2.5)}
                                sx={{
                                  flexGrow: 1,
                                  maxWidth: 190,
                                  bgcolor: tokens.trackBg,
                                  "& .MuiLinearProgress-bar": {
                                    bgcolor: i < 5 ? theme.palette.primary.main : alpha(theme.palette.primary.main, 0.65),
                                    borderRadius: "2px",
                                  },
                                }}
                              />
                              <Typography className="tabular" sx={{ fontWeight: 700, fontSize: "0.86rem", minWidth: 58 }}>
                                {fmtWeightPct(row.weight, 2)}
                              </Typography>
                            </Stack>
                          </TableCell>
                          <TableCell>
                            <ContributorChips row={row} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                {companies.rows.length > 25 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                    Showing the top 25 of {companies.rows.length} classified companies.
                  </Typography>
                ) : null}
              </>
            )}
            {companies.unknownWeight > 0.0005 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.25 }}>
                The unclassified remainder combines the non-top-10 portion of each ETF, cash and any incomplete data. It is not renormalised away, so
                company weights above are conservative lower bounds for companies inside funds.
              </Typography>
            ) : null}
          </DetailAccordion>

          {guardrailRows.length > 0 ? (
            <DetailAccordion
              rowId="guardrails"
              openRow={openDetail}
              onToggle={toggleDetail}
              icon={<VerifiedUserOutlinedIcon />}
              title="Guardrails: target vs current"
              subtitle="Exposure limits from the saved rebalancing policy evaluated on the target mix and the current portfolio."
              badge={guardrailBadge}
              summary={`${guardrailRows.length} limit${guardrailRows.length === 1 ? "" : "s"}`}
            >
              <GuardrailComparisonTable current={currentGuardrails} target={targetGuardrails} />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.25 }}>
                Hover a status chip for the exact weight and coverage caveat. “Unverified” means the unclassified part of the portfolio could still change
                the result.
              </Typography>
            </DetailAccordion>
          ) : null}

          <DetailAccordion
            rowId="composition"
            openRow={openDetail}
            onToggle={toggleDetail}
            icon={<StorageRoundedIcon />}
            title="Fund composition sources"
            subtitle="Which ETFs contribute to the look-through and how fresh each composition snapshot is."
            badge={
              snapshots.length > 0 ? (
                <Chip label={`${snapshots.length} fund${snapshots.length === 1 ? "" : "s"}`} size="small" variant="outlined" sx={{ height: 24, fontSize: "0.72rem" }} />
              ) : undefined
            }
            summary={snapshots.length > 0 ? snapshots[0].asOfDate ? `Latest as of ${fmtDate(snapshots[0].asOfDate)}` : undefined : "No snapshots"}
          >
            <Stack direction="row" justifyContent="flex-end" sx={{ mb: 1.25 }}>
              <Button component={RouterLink} to="/data" size="small" startIcon={<StorageRoundedIcon />}>
                Data
              </Button>
            </Stack>
            {snapshots.length === 0 ? (
              <Alert severity="info" sx={{ borderRadius: 1.25 }}>
                No ETF composition snapshots are available yet. Add an ETF with its ISIN on the Data page, or import a CSV snapshot.
              </Alert>
            ) : (
              <Stack spacing={1.25}>
                {snapshots.map((s) => (
                  <Box
                    key={s.instrumentId}
                    sx={{
                      p: 1.75,
                      borderRadius: 1,
                      border: "1px solid",
                      borderColor: "divider",
                      display: "flex",
                      gap: 1.5,
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Typography sx={{ fontWeight: 700, fontSize: "0.9rem" }}>{s.name}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                          {s.symbol}
                        </Typography>
                        <Chip label={`${fmtWeightPct(s.portfolioWeight, 1)} of portfolio`} size="small" variant="outlined" />
                        {s.source ? <Chip label={s.source === "justetf" ? "justETF" : s.source.toUpperCase()} size="small" /> : null}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.4 }}>
                        Company holdings cover {fmtPct(s.holdingsCoverage, 1)} of the fund (top holdings).{" "}
                        {s.asOfDate ? `Data as of ${fmtDate(s.asOfDate)}.` : "As-of date unknown."}
                      </Typography>
                    </Box>
                    <Tooltip title="Weight of company holdings available from this fund's snapshot">
                      <Box sx={{ minWidth: 110, textAlign: "right" }}>
                        <Typography className="tabular" sx={{ fontWeight: 800, fontSize: "1rem" }}>
                          {fmtPct(s.holdingsCoverage, 0)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          top-holdings cover
                        </Typography>
                      </Box>
                    </Tooltip>
                  </Box>
                ))}
              </Stack>
            )}
          </DetailAccordion>
        </Stack>
      </Box>
    </Stack>
  );
}
