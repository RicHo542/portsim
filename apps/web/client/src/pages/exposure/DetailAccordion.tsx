import type { ReactNode } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Box, Stack, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";

export default function DetailAccordion({
  rowId,
  openRow,
  onToggle,
  icon,
  title,
  subtitle,
  badge,
  summary,
  children,
}: {
  rowId: string;
  openRow: string | false;
  onToggle: (rowId: string, expanded: boolean) => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
  badge?: ReactNode;
  summary?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    // The wrapper is the Stack child that carries the 10px gap. Without it,
    // the Accordion's own expanded margin override (needed to cancel MUI's
    // 16px expanded margin) also cancels that gap and the opened row touches
    // the accordion above it.
    <Box>
      <Accordion
        expanded={openRow === rowId}
        onChange={(_, expanded) => onToggle(rowId, expanded)}
        disableGutters
        sx={{ "&.Mui-expanded": { margin: 0 } }}
      >
      <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />} sx={{ px: { xs: 2, md: 2.5 }, minHeight: 64 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: "100%", pr: 1, minWidth: 0 }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: 1,
              bgcolor: alpha(theme.palette.primary.main, 0.08),
              color: "primary.main",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              "& svg": { fontSize: 19 },
            }}
          >
            {icon}
          </Box>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="subtitle2" component="span" sx={{ fontWeight: 750 }}>
                {title}
              </Typography>
              {badge}
            </Stack>
            <Typography variant="caption" color="text.secondary" component="span" sx={{ display: "block", mt: 0.2 }}>
              {subtitle}
            </Typography>
          </Box>
          {summary ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" }, whiteSpace: "nowrap", pr: 1 }}>
              {summary}
            </Typography>
          ) : null}
        </Stack>
      </AccordionSummary>
        <AccordionDetails sx={{ px: { xs: 2, md: 2.5 }, pb: 2.5, pt: 1.5 }}>{children}</AccordionDetails>
      </Accordion>
    </Box>
  );
}
