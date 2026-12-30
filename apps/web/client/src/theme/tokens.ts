export type ThemeMode = "light" | "dark";

export interface ChartTokens {
  palette: string[];
  positive: string;
  negative: string;
  accent: string;
  tooltipBg: string;
  tooltipText: string;
  axisLine: string;
  axisLabel: string;
  axisLabelStrong: string;
  splitLine: string;
  legendText: string;
  dataZoomBg: string;
  dataZoomFiller: string;
  dataZoomHandle: string;
  dataZoomMoveHandle: string;
  dataZoomLine: string;
  dataZoomArea: string;
  dataZoomSelectedLine: string;
  dataZoomSelectedArea: string;
  windowBand: string;
  windowLabel: string;
  deterministic: string;
  histogramFill: string;
  histogramBorder: string;
  pieBorder: string;
  sliceLabel: string;
  emphasisShadow: string;
  otherClassified: string;
  notClassified: string;
  cash: string;
}

export interface SidebarTokens {
  background: string;
  text: string;
  mutedText: string;
  overline: string;
  activeBg: string;
  activeBgHover: string;
  hoverBg: string;
  hoverText: string;
  icon: string;
  iconActive: string;
  activeDot: string;
  divider: string;
  chipBg: string;
  chipText: string;
  chipBorder: string;
  infoIcon: string;
  infoIconBg: string;
  disclaimer: string;
  subtitle: string;
}

export interface AppTokens {
  mode: ThemeMode;
  chart: ChartTokens;
  /** Page background, ink and root chrome shared with styles.css. */
  bg: string;
  ink: string;
  bodyBackground: string;
  selectionBg: string;
  scrollbarThumb: string;
  /** Brand mark and shared surfaces. */
  brandGradient: string;
  brandShadow: string;
  brandIconColor: string;
  infoCardGradient: string;
  surfaceMutedStrong: string;
  surfaceMuted: string;
  surfaceMutedSoft: string;
  surfaceInset: string;
  surfaceInsetStrong: string;
  surfaceCash: string;
  trackBg: string;
  borderSubtle: string;
  borderDashed: string;
  cardShadow: string;
  cardHoverShadow: string;
  primaryButtonShadow: string;
  primaryButtonHoverShadow: string;
  tableHeadBg: string;
  tableHeadColor: string;
  mobileAppBarBg: string;
  sidebar: SidebarTokens;
}

const lightChart: ChartTokens = {
  palette: ["#0E7C66", "#E8A33D", "#3B6FB6", "#C0504D", "#7A5AA6", "#3C9AA6", "#8B6B3F", "#5C7A6B"],
  positive: "#0E7C66",
  negative: "#C0504D",
  accent: "#E8A33D",
  tooltipBg: "rgba(11,34,38,0.94)",
  tooltipText: "#FFFFFF",
  axisLine: "rgba(18,41,46,0.16)",
  axisLabel: "#6B7C81",
  axisLabelStrong: "#4F6166",
  splitLine: "rgba(18,41,46,0.06)",
  legendText: "#5B6D72",
  dataZoomBg: "rgba(18,41,46,0.04)",
  dataZoomFiller: "rgba(14,124,102,0.15)",
  dataZoomHandle: "#0E7C66",
  dataZoomMoveHandle: "rgba(14,124,102,0.35)",
  dataZoomLine: "rgba(14,124,102,0.4)",
  dataZoomArea: "rgba(14,124,102,0.1)",
  dataZoomSelectedLine: "#0E7C66",
  dataZoomSelectedArea: "rgba(14,124,102,0.18)",
  windowBand: "rgba(232,163,61,0.15)",
  windowLabel: "#8A5E15",
  deterministic: "#6B7C81",
  histogramFill: "rgba(14,124,102,0.72)",
  histogramBorder: "rgba(7,94,76,0.55)",
  pieBorder: "#FFFFFF",
  sliceLabel: "#FFFFFF",
  emphasisShadow: "rgba(0,0,0,0.18)",
  otherClassified: "#7D9295",
  notClassified: "#B6C4C2",
  cash: "#D7E2E0",
};

const darkChart: ChartTokens = {
  palette: ["#35C6A7", "#F0B253", "#76A7EA", "#E27B76", "#A98BE3", "#56BDCB", "#C89E72", "#82A99A"],
  positive: "#2FBD9F",
  negative: "#E27B76",
  accent: "#F0B253",
  tooltipBg: "rgba(6,16,18,0.96)",
  tooltipText: "#E7F1EF",
  axisLine: "rgba(231,241,239,0.18)",
  axisLabel: "#93A8A6",
  axisLabelStrong: "#B7C9C7",
  splitLine: "rgba(231,241,239,0.08)",
  legendText: "#A8BCBA",
  dataZoomBg: "rgba(231,241,239,0.05)",
  dataZoomFiller: "rgba(47,189,159,0.22)",
  dataZoomHandle: "#2FBD9F",
  dataZoomMoveHandle: "rgba(47,189,159,0.45)",
  dataZoomLine: "rgba(47,189,159,0.5)",
  dataZoomArea: "rgba(47,189,159,0.14)",
  dataZoomSelectedLine: "#2FBD9F",
  dataZoomSelectedArea: "rgba(47,189,159,0.22)",
  windowBand: "rgba(240,178,83,0.18)",
  windowLabel: "#F4C87A",
  deterministic: "#98ADAB",
  histogramFill: "rgba(47,189,159,0.65)",
  histogramBorder: "rgba(47,189,159,0.8)",
  pieBorder: "#102226",
  sliceLabel: "#FFFFFF",
  emphasisShadow: "rgba(0,0,0,0.45)",
  otherClassified: "#8A9E9C",
  notClassified: "#566B69",
  cash: "#3B5251",
};

const lightSidebar: SidebarTokens = {
  background: "linear-gradient(180deg, #0B2226 0%, #0D2A2E 52%, #10363A 100%)",
  text: "#FFFFFF",
  mutedText: "rgba(255,255,255,0.7)",
  overline: "rgba(255,255,255,0.36)",
  activeBg: "rgba(26,163,134,0.24)",
  activeBgHover: "rgba(26,163,134,0.3)",
  hoverBg: "rgba(255,255,255,0.06)",
  hoverText: "#FFFFFF",
  icon: "rgba(255,255,255,0.55)",
  iconActive: "#63D3B9",
  activeDot: "#63D3B9",
  divider: "rgba(255,255,255,0.08)",
  chipBg: "rgba(255,255,255,0.08)",
  chipText: "rgba(255,255,255,0.72)",
  chipBorder: "rgba(255,255,255,0.08)",
  infoIcon: "rgba(255,255,255,0.5)",
  infoIconBg: "rgba(255,255,255,0.05)",
  disclaimer: "rgba(255,255,255,0.36)",
  subtitle: "rgba(255,255,255,0.5)",
};

const darkSidebar: SidebarTokens = {
  background: "linear-gradient(180deg, #071316 0%, #0A1E22 52%, #0E2C30 100%)",
  text: "#F2F8F7",
  mutedText: "rgba(242,248,247,0.72)",
  overline: "rgba(242,248,247,0.4)",
  activeBg: "rgba(47,189,159,0.2)",
  activeBgHover: "rgba(47,189,159,0.28)",
  hoverBg: "rgba(242,248,247,0.07)",
  hoverText: "#FFFFFF",
  icon: "rgba(242,248,247,0.56)",
  iconActive: "#6FE0C8",
  activeDot: "#6FE0C8",
  divider: "rgba(242,248,247,0.09)",
  chipBg: "rgba(242,248,247,0.08)",
  chipText: "rgba(242,248,247,0.74)",
  chipBorder: "rgba(242,248,247,0.09)",
  infoIcon: "rgba(242,248,247,0.55)",
  infoIconBg: "rgba(242,248,247,0.06)",
  disclaimer: "rgba(242,248,247,0.4)",
  subtitle: "rgba(242,248,247,0.52)",
};

const lightTokens: AppTokens = {
  mode: "light",
  chart: lightChart,
  bg: "#F1F5F4",
  ink: "#12292E",
  bodyBackground:
    "radial-gradient(1200px 500px at 78% -10%, rgba(14, 124, 102, 0.10), transparent 60%), radial-gradient(900px 420px at 0% 0%, rgba(232, 163, 61, 0.08), transparent 55%), #F1F5F4",
  selectionBg: "rgba(14,124,102,0.2)",
  scrollbarThumb: "rgba(18,41,46,0.16)",
  brandGradient: "linear-gradient(145deg, #1AA386, #0B6B58)",
  brandShadow: "0 10px 22px -10px rgba(14,124,102,0.8)",
  brandIconColor: "#FFFFFF",
  infoCardGradient: "linear-gradient(160deg, #FFFFFF 0%, #F5FAF8 100%)",
  surfaceMutedStrong: "rgba(247,250,249,0.9)",
  surfaceMuted: "rgba(247,250,249,0.8)",
  surfaceMutedSoft: "rgba(247,250,249,0.62)",
  surfaceInset: "rgba(18,41,46,0.03)",
  surfaceInsetStrong: "rgba(18,41,46,0.06)",
  surfaceCash: "#EDF3F1",
  trackBg: "rgba(18,41,46,0.06)",
  borderSubtle: "rgba(18,41,46,0.07)",
  borderDashed: "rgba(18,41,46,0.14)",
  cardShadow: "0 1px 2px rgba(18,41,46,0.03), 0 14px 32px -22px rgba(18,41,46,0.24)",
  cardHoverShadow: "0 0 0 2px rgba(14,124,102,0.15), 0 14px 32px -22px rgba(18,41,46,0.24)",
  primaryButtonShadow: "0 8px 18px -10px rgba(14,124,102,0.75)",
  primaryButtonHoverShadow: "0 10px 22px -10px rgba(14,124,102,0.85)",
  tableHeadBg: "#F7FAF9",
  tableHeadColor: "#66777B",
  mobileAppBarBg: "rgba(241,245,244,0.86)",
  sidebar: lightSidebar,
};

const darkTokens: AppTokens = {
  mode: "dark",
  chart: darkChart,
  bg: "#0A1518",
  ink: "#E7F1EF",
  bodyBackground:
    "radial-gradient(1200px 500px at 78% -10%, rgba(47, 189, 159, 0.12), transparent 60%), radial-gradient(900px 420px at 0% 0%, rgba(240, 178, 83, 0.07), transparent 55%), #0A1518",
  selectionBg: "rgba(47,189,159,0.3)",
  scrollbarThumb: "rgba(231,241,239,0.18)",
  brandGradient: "linear-gradient(145deg, #22B596, #0C7560)",
  brandShadow: "0 10px 22px -10px rgba(0,0,0,0.7)",
  brandIconColor: "#FFFFFF",
  infoCardGradient: "linear-gradient(160deg, #102226 0%, #0C1B1F 100%)",
  surfaceMutedStrong: "rgba(16,34,38,0.92)",
  surfaceMuted: "rgba(16,34,38,0.72)",
  surfaceMutedSoft: "rgba(16,34,38,0.5)",
  surfaceInset: "rgba(231,241,239,0.04)",
  surfaceInsetStrong: "rgba(231,241,239,0.08)",
  surfaceCash: "rgba(231,241,239,0.06)",
  trackBg: "rgba(231,241,239,0.09)",
  borderSubtle: "rgba(231,241,239,0.08)",
  borderDashed: "rgba(231,241,239,0.18)",
  cardShadow: "0 1px 2px rgba(0,0,0,0.35), 0 18px 38px -22px rgba(0,0,0,0.65)",
  cardHoverShadow: "0 0 0 2px rgba(47,189,159,0.3), 0 14px 32px -22px rgba(0,0,0,0.7)",
  primaryButtonShadow: "0 8px 18px -10px rgba(47,189,159,0.55)",
  primaryButtonHoverShadow: "0 10px 22px -10px rgba(47,189,159,0.65)",
  tableHeadBg: "#0E2024",
  tableHeadColor: "#93A8A6",
  mobileAppBarBg: "rgba(10,21,24,0.82)",
  sidebar: darkSidebar,
};

export const TOKENS: Record<ThemeMode, AppTokens> = { light: lightTokens, dark: darkTokens };

export function getTokens(mode: ThemeMode): AppTokens {
  return TOKENS[mode];
}
