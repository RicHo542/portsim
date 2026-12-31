import {
  Box,
  Chip,
  CircularProgress,
  IconButton,
  Stack,
  TableCell,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useTheme } from "@mui/material/styles";
import type { DataStatusItem } from "../../types";
import { fmtDate, fmtDateTime, fmtPct, instrumentKindLabel } from "../../format";
import { instrumentKindStyle } from "../../theme";

const SNAPSHOT_SOURCE_LABELS: Record<string, string> = {
  justetf: "justETF",
  ishares: "iShares",
  xtrackers: "Xtrackers",
  amundi: "Amundi",
  spdr: "SPDR",
  invesco: "Invesco",
  vanguard: "Vanguard",
  csv: "CSV",
};

function snapshotSourceLabel(source?: string): string {
  if (!source) return "";
  return SNAPSHOT_SOURCE_LABELS[source.toLowerCase()] ?? source.toUpperCase();
}

interface Props {
  item: DataStatusItem;
  refreshing: boolean;
  deleting: boolean;
  onRefresh: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function DataRow({ item, refreshing, deleting, onRefresh, onEdit, onDelete }: Props) {
  const theme = useTheme();
  const i = item.instrument;
  const kindStyle = instrumentKindStyle(theme, i.kind);
  return (
    <TableRow hover>
      <TableCell>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Box
            sx={{
              width: 30,
              height: 30,
              borderRadius: 1,
              flexShrink: 0,
              display: "grid",
              placeItems: "center",
              fontSize: "0.6rem",
              fontWeight: 800,
              bgcolor: kindStyle.bgcolor,
              color: kindStyle.color,
            }}
          >
            {i.kind === "etf" ? "ETF" : i.kind === "other" ? "OT" : "ST"}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }} noWrap>
              {i.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 600 }}>
              {i.symbol}
            </Typography>
            {i.isin ? (
              <Typography variant="caption" color="text.disabled" sx={{ display: "block", fontSize: "0.66rem" }}>
                {i.isin}
              </Typography>
            ) : i.kind === "etf" ? (
              <Typography variant="caption" color="warning.main" sx={{ display: "block", fontSize: "0.66rem" }}>
                No ISIN
              </Typography>
            ) : null}
          </Box>
        </Stack>
      </TableCell>
      <TableCell>
        <Chip label={instrumentKindLabel(i.kind)} size="small" variant="outlined" />
      </TableCell>
      <TableCell>{i.currency}</TableCell>
      <TableCell>
        {item.barCount > 0 ? (
          <>
            <Typography className="tabular" sx={{ fontSize: "0.84rem", fontWeight: 600 }}>
              {item.barCount.toLocaleString("en-US")} days
            </Typography>
            <Typography variant="caption" color="text.secondary" className="tabular">
              {fmtDate(item.firstDate)} → {fmtDate(item.lastDate)}
            </Typography>
          </>
        ) : (
          <Typography variant="caption" color="text.disabled">
            No price history
          </Typography>
        )}
      </TableCell>
      <TableCell>
        <Typography variant="caption" color="text.secondary">
          {fmtDateTime(item.lastFetched)}
        </Typography>
      </TableCell>
      <TableCell>
        {i.kind === "etf" ? (
          item.snapshotDate ? (
            <>
              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  as of {fmtDate(item.snapshotDate)}
                </Typography>
                <Chip label={snapshotSourceLabel(item.snapshotSource)} size="small" sx={{ height: 20, fontSize: "0.62rem" }} />
                {item.holdingsComplete ? <Chip label="Full holdings" size="small" color="success" variant="outlined" sx={{ height: 20, fontSize: "0.62rem" }} /> : null}
              </Stack>
              <Typography variant="caption" color="text.secondary" className="tabular">
                {item.holdingsComplete ? "complete holdings list" : `company coverage ${item.snapshotCoverage != null ? fmtPct(item.snapshotCoverage, 1) : "—"}`}
              </Typography>
            </>
          ) : !i.isin || item.compositionStatus === "missing_isin" ? (
            <>
              <Typography variant="caption" color="warning.main" sx={{ display: "block", fontWeight: 700 }}>
                ISIN missing
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                Add or resolve an ISIN to load composition
              </Typography>
            </>
          ) : (
            <>
              <Typography variant="caption" color="warning.main" sx={{ display: "block", fontWeight: 700 }}>
                Composition not loaded
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                ISIN {i.isin} · refresh or edit to retry
              </Typography>
            </>
          )
        ) : i.kind === "other" ? (
          <Typography variant="caption" color="text.disabled">
            No composition
          </Typography>
        ) : (
          <Typography variant="caption" color="text.disabled">
            Company profile
          </Typography>
        )}
      </TableCell>
      <TableCell align="right">
        <Tooltip title={`Edit ISIN for ${i.symbol}`}>
          <span>
            <IconButton size="small" onClick={onEdit} aria-label={`Edit ISIN for ${i.symbol}`}>
              <EditRoundedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={`Refresh ${i.symbol} from provider`}>
          <span>
            <IconButton size="small" onClick={onRefresh} disabled={refreshing} aria-label={`Refresh ${i.symbol}`}>
              {refreshing ? <CircularProgress size={16} /> : <RefreshRoundedIcon fontSize="small" />}
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={`Delete ${i.symbol} and stored data`}>
          <span>
            <IconButton
              size="small"
              onClick={onDelete}
              disabled={deleting}
              aria-label={`Delete ${i.symbol}`}
              sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}
            >
              {deleting ? <CircularProgress size={16} color="error" /> : <DeleteOutlineRoundedIcon fontSize="small" />}
            </IconButton>
          </span>
        </Tooltip>
      </TableCell>
    </TableRow>
  );
}
