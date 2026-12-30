import type { ReactNode } from "react";
import { Paper, Stack, Tooltip, Typography } from "@mui/material";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { alpha, useTheme } from "@mui/material/styles";
import { useAppTokens } from "../theme";

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Optional explanation shown behind an info icon next to the label. */
  tip?: string;
  tone?: "default" | "positive" | "negative" | "accent";
  size?: "sm" | "md";
}

export default function StatCard({ label, value, hint, tip, tone = "default", size = "md" }: StatCardProps) {
  const theme = useTheme();
  const tokens = useAppTokens();
  const chart = tokens.chart;
  const accent =
    tone === "positive"
      ? chart.positive
      : tone === "negative"
        ? chart.negative
        : tone === "accent"
          ? chart.accent
          : theme.palette.primary.main;
  return (
    <Paper
      sx={{
        p: 2,
        borderRadius: 1.25,
        border: `1px solid ${tokens.borderSubtle}`,
        backgroundColor: "background.paper",
        minWidth: 0,
        position: "relative",
        overflow: "hidden",
        "&::before": {
          content: '""',
          position: "absolute",
          left: 0,
          top: 14,
          bottom: 14,
          width: 3,
          borderRadius: 1.25,
          backgroundColor: tone === "default" ? alpha(accent, 0.28) : accent,
        },
      }}
    >
      <Stack direction="row" spacing={0.4} alignItems="center" sx={{ pl: 0.75 }}>
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{ display: "block", lineHeight: 1.3, fontSize: "0.65rem" }}
        >
          {label}
        </Typography>
        {tip ? (
          <Tooltip title={tip} placement="top">
            <InfoOutlinedIcon
              aria-label={`${label} explanation`}
              sx={{ fontSize: 13, color: "text.disabled", cursor: "help", flexShrink: 0 }}
            />
          </Tooltip>
        ) : null}
      </Stack>
      <Typography
        className="tabular"
        sx={{
          pl: 0.75,
          mt: 0.5,
          fontWeight: 800,
          letterSpacing: "-0.025em",
          fontSize: size === "sm" ? "1.2rem" : "1.55rem",
          lineHeight: 1.15,
          color: tone === "positive" ? chart.positive : tone === "negative" ? chart.negative : "text.primary",
          overflowWrap: "anywhere",
        }}
      >
        {value}
      </Typography>
      {hint ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", pl: 0.75, mt: 0.5, lineHeight: 1.4 }}>
          {hint}
        </Typography>
      ) : null}
    </Paper>
  );
}
