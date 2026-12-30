import { Box, Chip, Stack, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import type { ConstraintEvaluation } from "../../types";
import { DIMENSION_LABELS, fmtWeightPct } from "../../format";
import { guardrailChipColor } from "./rebalanceDraft";

export default function GuardrailList({ items, empty }: { items: ConstraintEvaluation[]; empty: string }) {
  const theme = useTheme();
  if (items.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
        {empty}
      </Typography>
    );
  }
  return (
    <Stack spacing={1.25}>
      {items.map((g, i) => (
        <Box
          key={`${g.constraint.dimension}-${g.constraint.label}-${i}`}
          sx={{
            p: 1.5,
            borderRadius: 1.25,
            border: "1px solid",
            borderColor: "divider",
            bgcolor:
              g.status === "violation"
                ? alpha(theme.palette.error.main, 0.04)
                : g.status === "unverified"
                  ? alpha(theme.palette.secondary.main, 0.05)
                  : alpha(theme.palette.primary.main, 0.035),
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
            <Typography sx={{ fontWeight: 700, fontSize: "0.88rem" }}>
              {DIMENSION_LABELS[g.constraint.dimension] ?? g.constraint.dimension} · {g.constraint.label}
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography className="tabular" sx={{ fontWeight: 700, fontSize: "0.86rem" }}>
                {fmtWeightPct(g.actualWeight, 2)}
              </Typography>
              <Chip label={g.status === "ok" ? "Pass" : g.status === "violation" ? "Violation" : "Unverified"} size="small" color={guardrailChipColor(g.status)} />
            </Stack>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
            {g.message}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}
