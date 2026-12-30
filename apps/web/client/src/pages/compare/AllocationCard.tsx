import { Box, Chip, Stack, Typography } from "@mui/material";
import type { ComparePortfolio } from "../../types";
import { fmtPct, fmtWeightPct } from "../../format";
import { topRows } from "./compareModel";

export default function AllocationCard({ cp, color }: { cp: ComparePortfolio; color: string }) {
  const dims = cp.exposure.dimensions;
  return (
    <Box sx={{ p: 2, borderRadius: 1.25, border: "1px solid", borderColor: "divider", height: "100%" }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
        <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: color }} />
        <Typography sx={{ fontWeight: 750 }} noWrap title={cp.name}>
          {cp.name}
        </Typography>
      </Stack>
      {(
        [
          ["Regions", dims.region],
          ["Countries", dims.country],
          ["Sectors", dims.sector],
          ["Companies", dims.company],
        ] as const
      ).map(([label, dim]) => (
        <Box key={label} sx={{ mb: 1.25, "&:last-child": { mb: 0 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", fontSize: "0.63rem" }}>
              {label}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {fmtPct(dim?.coverage ?? 0, 0)} classified
            </Typography>
          </Stack>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
            {topRows(dim).length === 0 ? (
              <Typography variant="caption" color="text.disabled">
                No data
              </Typography>
            ) : (
              topRows(dim).map((r) => (
                <Chip key={r.label} label={`${r.label} ${fmtWeightPct(r.weight, 1)}`} size="small" variant="outlined" sx={{ maxWidth: 210 }} />
              ))
            )}
          </Stack>
        </Box>
      ))}
    </Box>
  );
}
