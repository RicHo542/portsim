import { createTheme } from "@mui/material/styles";
import type { ThemeMode } from "./tokens";
import { getTokens, type AppTokens } from "./tokens";

const typography = {
  fontFamily:
    'Inter, "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  h1: { fontWeight: 800, letterSpacing: "-0.035em" },
  h2: { fontWeight: 800, letterSpacing: "-0.03em" },
  h3: { fontWeight: 800, letterSpacing: "-0.025em" },
  h4: { fontWeight: 750, letterSpacing: "-0.02em" },
  h5: { fontWeight: 700, letterSpacing: "-0.015em" },
  h6: { fontWeight: 700, letterSpacing: "-0.01em" },
  subtitle1: { fontWeight: 650 },
  subtitle2: { fontWeight: 650 },
  button: { textTransform: "none" as const, fontWeight: 650, letterSpacing: "-0.005em" },
  overline: { fontWeight: 750, letterSpacing: "0.11em", fontSize: "0.68rem" },
  body2: { lineHeight: 1.6 },
};

function paletteFor(mode: ThemeMode) {
  if (mode === "dark") {
    return {
      mode,
      primary: { main: "#2FBD9F", dark: "#1F8F78", light: "#78E0C7", contrastText: "#04110F" },
      secondary: { main: "#F0B253", dark: "#C98A2E", light: "#F8CF86", contrastText: "#1D1405" },
      error: { main: "#E27B76" },
      warning: { main: "#E0A24A" },
      success: { main: "#2FBD9F" },
      info: { main: "#7AA6E6" },
      background: { default: "#0A1518", paper: "#102226" },
      text: { primary: "#E7F1EF", secondary: "#96ABA9" },
      divider: "rgba(231,241,239,0.09)",
    };
  }
  return {
    mode,
    primary: { main: "#0E7C66", dark: "#075E4C", light: "#46A991", contrastText: "#FFFFFF" },
    secondary: { main: "#E8A33D", dark: "#B97A1F", light: "#F4C76B" },
    error: { main: "#C0504D" },
    warning: { main: "#D18B24" },
    success: { main: "#0E7C66" },
    info: { main: "#3B6FB6" },
    background: { default: "#F1F5F4", paper: "#FFFFFF" },
    text: { primary: "#12292E", secondary: "#5B6D72" },
    divider: "rgba(18,41,46,0.09)",
  };
}

function componentOverrides(tokens: AppTokens) {
  return {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          fontFeatureSettings: '"cv11", "ss01"',
          backgroundColor: tokens.bg,
          color: tokens.ink,
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: "none" },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          border: `1px solid ${tokens.borderSubtle}`,
          boxShadow: tokens.cardShadow,
          borderRadius: 10,
        },
      },
    },
    MuiCardContent: {
      styleOverrides: { root: { padding: 22, "&:last-child": { paddingBottom: 22 } } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 6, paddingInline: 16, minHeight: 38 },
        containedPrimary: {
          boxShadow: tokens.primaryButtonShadow,
          "&:hover": { boxShadow: tokens.primaryButtonHoverShadow },
        },
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 6 } } },
    MuiTextField: { defaultProps: { size: "small" as const } },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 4, fontWeight: 600 },
        sizeSmall: { height: 24, fontSize: "0.72rem" },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: tokens.borderSubtle },
        head: {
          fontSize: "0.68rem",
          fontWeight: 750,
          letterSpacing: "0.07em",
          textTransform: "uppercase" as const,
          color: tokens.tableHeadColor,
          backgroundColor: tokens.tableHeadBg,
          whiteSpace: "nowrap" as const,
        },
      },
    },
    MuiTableRow: {
      styleOverrides: { root: { "&:last-child td": { borderBottom: 0 } } },
    },
    MuiAccordion: {
      defaultProps: { elevation: 0, disableGutters: true },
      styleOverrides: {
        root: {
          border: `1px solid ${tokens.borderSubtle}`,
          borderRadius: 10,
          boxShadow: tokens.cardShadow,
          overflow: "hidden",
          "&:before": { display: "none" },
        },
      },
    },
    MuiAccordionSummary: {
      styleOverrides: { root: { paddingInline: 22, minHeight: 68 }, content: { marginBlock: 12 } },
    },
    MuiAccordionDetails: { styleOverrides: { root: { padding: "12px 22px 22px" } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 10 } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          borderRadius: 4,
          fontSize: "0.75rem",
          padding: "7px 10px",
          backgroundColor: tokens.chart.tooltipBg,
          color: tokens.chart.tooltipText,
        },
      },
    },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 2, height: 6 } } },
    MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: 1.5 } } },
    MuiTab: {
      styleOverrides: {
        root: { textTransform: "none" as const, fontWeight: 650, fontSize: "0.92rem", minHeight: 46 },
      },
    },
  };
}

export function createAppTheme(mode: ThemeMode) {
  const tokens = getTokens(mode);
  return createTheme({
    palette: paletteFor(mode),
    shape: { borderRadius: 6 },
    typography,
    components: componentOverrides(tokens),
  });
}
