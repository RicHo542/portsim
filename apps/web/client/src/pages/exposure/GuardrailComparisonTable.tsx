import { Box, Chip, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography } from "@mui/material";
import type { ConstraintEvaluation } from "../../types";
import { DIMENSION_LABELS, fmtPct, fmtWeightPct } from "../../format";
import { fmtDeltaPp } from "./ExposureRows";

function guardrailColor(status: string): "success" | "error" | "warning" {
  if (status === "ok") return "success";
  if (status === "violation") return "error";
  return "warning";
}

function guardrailLabel(c: ConstraintEvaluation["constraint"]): string {
  const bounds: string[] = [];
  if (c.minWeight != null) bounds.push(`min ${fmtPct(c.minWeight, 0)}`);
  if (c.maxWeight != null) bounds.push(`max ${fmtPct(c.maxWeight, 0)}`);
  return `${DIMENSION_LABELS[c.dimension] ?? c.dimension} · ${c.label}${bounds.length ? ` (${bounds.join(", ")})` : ""}`;
}

function guardrailStatusLabel(status: string): string {
  if (status === "ok") return "Pass";
  if (status === "violation") return "Violation";
  return "Unverified";
}

export default function GuardrailComparisonTable({
  current,
  target,
}: {
  current: ConstraintEvaluation[];
  target: ConstraintEvaluation[];
}) {
  if (current.length === 0 && target.length === 0) return null;
  const rows = target.length ? target : current;
  return (
    <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.25, overflowX: "auto" }}>
      <Table size="small" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Limit</TableCell>
            <TableCell align="right">Current</TableCell>
            <TableCell align="right">Target</TableCell>
            <TableCell align="right">Target − current</TableCell>
            <TableCell>Target check</TableCell>
            <TableCell>Current check</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((tg, i) => {
            const cg = current[i];
            const actualCurrent = cg?.actualWeight ?? 0;
            const actualTarget = tg.actualWeight;
            return (
              <TableRow key={`${tg.constraint.dimension}-${tg.constraint.label}-${i}`} hover>
                <TableCell>
                  <Typography sx={{ fontWeight: 650, fontSize: "0.86rem" }}>{guardrailLabel(tg.constraint)}</Typography>
                </TableCell>
                <TableCell align="right" className="tabular">
                  {fmtWeightPct(actualCurrent, 2)}
                </TableCell>
                <TableCell align="right" className="tabular">
                  {fmtWeightPct(actualTarget, 2)}
                </TableCell>
                <TableCell align="right" className="tabular" sx={{ fontWeight: 650 }}>
                  {fmtDeltaPp(actualTarget - actualCurrent)}
                </TableCell>
                <TableCell>
                  <Tooltip title={tg.message}>
                    <Chip label={guardrailStatusLabel(tg.status)} size="small" color={guardrailColor(tg.status)} />
                  </Tooltip>
                </TableCell>
                <TableCell>
                  {cg ? (
                    <Tooltip title={cg.message}>
                      <Chip label={guardrailStatusLabel(cg.status)} size="small" color={guardrailColor(cg.status)} />
                    </Tooltip>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
