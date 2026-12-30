import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import { useThemeMode } from "../theme";

interface ThemeToggleProps {
  /** Icon-only layout for the desktop rail. */
  compact?: boolean;
  /** Surface the button is rendered on; defaults to the sidebar. */
  surface?: "sidebar" | "appbar";
}

export default function ThemeToggle({ compact = false, surface = "sidebar" }: ThemeToggleProps) {
  const { mode, toggleMode, tokens } = useThemeMode();
  const isDark = mode === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";
  const Icon = isDark ? LightModeOutlinedIcon : DarkModeOutlinedIcon;

  if (surface === "appbar") {
    return (
      <Tooltip title={label}>
        <IconButton onClick={toggleMode} aria-label={label} color="inherit">
          <Icon fontSize="small" />
        </IconButton>
      </Tooltip>
    );
  }

  const sidebar = tokens.sidebar;
  const buttonSx = {
    color: sidebar.icon,
    bgcolor: "transparent",
    transition: "background-color 160ms ease, color 160ms ease",
    "&:hover": { bgcolor: sidebar.hoverBg, color: sidebar.hoverText },
  } as const;

  if (compact) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center" }}>
        <Tooltip title={label} placement="right">
          <IconButton onClick={toggleMode} aria-label={label} size="small" sx={{ ...buttonSx, width: 32, height: 32 }}>
            <Icon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Box>
    );
  }

  return (
    <Box
      component="button"
      type="button"
      onClick={toggleMode}
      aria-label={label}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        width: "100%",
        px: 1.25,
        py: 0.8,
        mb: 1.25,
        border: `1px solid ${sidebar.chipBorder}`,
        borderRadius: 1,
        bgcolor: sidebar.chipBg,
        color: sidebar.chipText,
        cursor: "pointer",
        font: "inherit",
        textAlign: "left",
        transition: "background-color 160ms ease, color 160ms ease",
        "&:hover": { bgcolor: sidebar.hoverBg, color: sidebar.hoverText },
      }}
    >
      <Icon sx={{ fontSize: 18 }} />
      <Typography component="span" sx={{ fontSize: "0.76rem", fontWeight: 600 }}>
        {isDark ? "Light mode" : "Dark mode"}
      </Typography>
    </Box>
  );
}
