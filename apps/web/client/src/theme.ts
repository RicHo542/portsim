import { createTheme } from "@mui/material/styles";

export const CHART_COLORS = ["#0E7C66", "#E8A33D", "#3B6FB6", "#C0504D", "#7A5AA6", "#3C9AA6", "#8B6B3F", "#5C7A6B"];
export const POSITIVE = "#0E7C66";
export const NEGATIVE = "#C0504D";

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: { main: "#0E7C66", dark: "#075E4C", light: "#46A991", contrastText: "#FFFFFF" },
    secondary: { main: "#E8A33D", dark: "#B97A1F", light: "#F4C76B" },
    error: { main: "#C0504D" },
    warning: { main: "#D18B24" },
    success: { main: "#0E7C66" },
    info: { main: "#3B6FB6" },
    background: { default: "#F1F5F4", paper: "#FFFFFF" },
    text: { primary: "#12292E", secondary: "#5B6D72" },
    divider: "rgba(18, 41, 46, 0.09)",
  },
  shape: { borderRadius: 6 },
  typography: {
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
    button: { textTransform: "none", fontWeight: 650, letterSpacing: "-0.005em" },
    overline: { fontWeight: 750, letterSpacing: "0.11em", fontSize: "0.68rem" },
    body2: { lineHeight: 1.6 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontFeatureSettings: '"cv11", "ss01"' },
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
          border: "1px solid rgba(18, 41, 46, 0.07)",
          boxShadow: "0 1px 2px rgba(18,41,46,0.03), 0 14px 32px -22px rgba(18,41,46,0.24)",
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
          boxShadow: "0 8px 18px -10px rgba(14,124,102,0.75)",
          "&:hover": { boxShadow: "0 10px 22px -10px rgba(14,124,102,0.85)" },
        },
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 6 } } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 4, fontWeight: 600 },
        sizeSmall: { height: 24, fontSize: "0.72rem" },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: "rgba(18, 41, 46, 0.07)" },
        head: {
          fontSize: "0.68rem",
          fontWeight: 750,
          letterSpacing: "0.07em",
          textTransform: "uppercase",
          color: "#66777B",
          backgroundColor: "#F7FAF9",
          whiteSpace: "nowrap",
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
          border: "1px solid rgba(18, 41, 46, 0.07)",
          borderRadius: 10,
          boxShadow: "0 1px 2px rgba(18,41,46,0.03), 0 14px 32px -22px rgba(18,41,46,0.24)",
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
      styleOverrides: { tooltip: { borderRadius: 4, fontSize: "0.75rem", padding: "7px 10px" } },
    },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 2, height: 6 } } },
    MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: 1.5 } } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 650, fontSize: "0.92rem", minHeight: 46 } } },
  },
});
