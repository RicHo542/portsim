import type { ReactNode } from "react";
import { Box, Typography } from "@mui/material";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import { fmtDate, fmtYears } from "../format";

interface Props {
  label?: string;
  startDate?: string | null;
  endDate?: string | null;
  years?: number | null;
  tone?: "default" | "warning";
  children?: ReactNode;
}

/**
 * A compact, always-visible explanation of the shared date window a
 * calculation uses. Kept as a single component so Performance, Savings
 * target and other analyses describe their common timeframe consistently.
 */
export default function CommonTimeframeNote({
  label = "Common timeframe",
  startDate,
  endDate,
  years,
  tone = "default",
  children,
}: Props) {
  if (!startDate || !endDate) return null;
  const warning = tone === "warning";
  return (
    <Box
      role="note"
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        px: 1.25,
        py: 1,
        borderRadius: 1.25,
        border: "1px solid",
        borderColor: warning ? "rgba(232,163,61,0.45)" : "divider",
        bgcolor: warning ? "rgba(232,163,61,0.06)" : "rgba(247,250,249,0.78)",
      }}
    >
      <CalendarMonthOutlinedIcon
        aria-hidden
        sx={{ fontSize: 17, color: warning ? "warning.dark" : "primary.main", mt: "1px", flexShrink: 0 }}
      />
      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.55 }}>
        <Box component="span" sx={{ fontWeight: 750, color: "text.primary" }}>
          {label}:
        </Box>{" "}
        <Box component="span" className="tabular" sx={{ fontWeight: 700, color: "text.primary" }}>
          {fmtDate(startDate)} → {fmtDate(endDate)}
        </Box>
        {years != null ? ` (${fmtYears(years)})` : ""}
        {children ? <> {children}</> : null}
      </Typography>
    </Box>
  );
}
