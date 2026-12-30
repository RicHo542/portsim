import type { ReactNode } from "react";
import { Alert, AlertTitle, Box, Button, Paper, Skeleton, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { useAppTokens } from "../theme";

export function LoadingBlock({ lines = 4, height = 280 }: { lines?: number; height?: number }) {
  return (
    <Paper sx={{ p: 3, borderRadius: 1.5 }}>
      <Skeleton variant="text" width="34%" height={30} />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} variant="rounded" height={i === 0 ? height : 22} sx={{ mt: i === 0 ? 2 : 1.2, borderRadius: 1 }} />
      ))}
    </Paper>
  );
}

export function InlineLoading({ label = "Loading…", height = 120 }: { label?: string; height?: number }) {
  return (
    <Box sx={{ py: 4, textAlign: "center", minHeight: height }}>
      <Skeleton variant="rounded" height={Math.min(48, height - 24)} sx={{ maxWidth: 320, mx: "auto", borderRadius: 1 }} />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
        {label}
      </Typography>
    </Box>
  );
}

export function ErrorPanel({ error, title = "Something went wrong", onRetry }: { error: unknown; title?: string; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "An unexpected error occurred.";
  return (
    <Alert
      severity="error"
      sx={{ borderRadius: 1.25, alignItems: "center" }}
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    >
      <AlertTitle>{title}</AlertTitle>
      {message}
    </Alert>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  const tokens = useAppTokens();
  return (
    <Paper sx={{ p: { xs: 3, md: 5 }, textAlign: "center", borderRadius: 1.5, borderStyle: "dashed", borderWidth: 1.5, borderColor: tokens.borderDashed }}>
      {icon ? <Box sx={{ mb: 1.5, color: "primary.main", "& svg": { fontSize: 40 } }}>{icon}</Box> : null}
      <Typography variant="h6">{title}</Typography>
      {description ? (
        <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 520, mx: "auto" }}>
          {description}
        </Typography>
      ) : null}
      {action ? <Box sx={{ mt: 2.5 }}>{action}</Box> : null}
    </Paper>
  );
}

export function NotFoundPanel({ title = "Not found", description, backTo = "/portfolios", backLabel = "Back to portfolios" }: { title?: string; description?: string; backTo?: string; backLabel?: string }) {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <Button component={RouterLink} to={backTo} variant="contained">
          {backLabel}
        </Button>
      }
    />
  );
}

export function WarningsAlert({ warnings, severity = "warning" }: { warnings?: string[] | null; severity?: "warning" | "info" }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <Alert severity={severity} sx={{ borderRadius: 1.25, alignItems: "flex-start", "& ul": { m: 0, pl: 2.2 } }}>
      <Stack component="ul" spacing={0.4}>
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </Stack>
    </Alert>
  );
}
