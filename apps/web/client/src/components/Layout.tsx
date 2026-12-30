import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  AppBar,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import MenuIcon from "@mui/icons-material/Menu";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import CompareArrowsRoundedIcon from "@mui/icons-material/CompareArrowsRounded";
import StorageRoundedIcon from "@mui/icons-material/StorageRounded";
import ShowChartRoundedIcon from "@mui/icons-material/ShowChartRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { useAppTokens } from "../theme";
import ThemeToggle from "./ThemeToggle";

const DRAWER_WIDTH = 248;
const RAIL_WIDTH = 64;

interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  match: (path: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Portfolios",
    to: "/portfolios",
    icon: <AccountBalanceWalletOutlinedIcon />,
    match: (p) => p.startsWith("/portfolios"),
  },
  {
    label: "Compare",
    to: "/compare",
    icon: <CompareArrowsRoundedIcon />,
    match: (p) => p.startsWith("/compare"),
  },
  {
    label: "Data",
    to: "/data",
    icon: <StorageRoundedIcon />,
    match: (p) => p.startsWith("/data"),
  },
];

function Brand({ compact = false }: { compact?: boolean }) {
  const tokens = useAppTokens();
  const sidebar = tokens.sidebar;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.4, minWidth: 0 }}>
      <Box
        role="img"
        aria-label="Portsim"
        sx={{
          width: 38,
          height: 38,
          borderRadius: 1,
          background: tokens.brandGradient,
          display: "grid",
          placeItems: "center",
          boxShadow: tokens.brandShadow,
          flexShrink: 0,
        }}
      >
        <ShowChartRoundedIcon sx={{ color: tokens.brandIconColor, fontSize: 23 }} />
      </Box>
      {compact ? null : (
        <Box>
          <Typography sx={{ color: sidebar.text, fontWeight: 800, fontSize: "1.15rem", letterSpacing: "-0.02em", lineHeight: 1.1 }}>
            Portsim
          </Typography>
          <Typography sx={{ color: sidebar.subtitle, fontSize: "0.68rem", letterSpacing: "0.08em", textTransform: "uppercase" }}>
            Portfolio lab
          </Typography>
        </Box>
      )}
    </Box>
  );
}

function DrawerContent({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const sidebar = useAppTokens().sidebar;
  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        color: sidebar.text,
        background: sidebar.background,
        px: compact ? 0.75 : 2,
        py: 3,
        transition: "padding 180ms ease",
      }}
    >
      <Box
        sx={{
          px: compact ? 0 : 1,
          mb: 3.5,
          display: "flex",
          alignItems: "center",
          justifyContent: compact ? "center" : "flex-start",
        }}
      >
        <Brand compact={compact} />
      </Box>
      {compact ? null : (
        <Typography
          variant="overline"
          sx={{ color: sidebar.overline, px: 1.5, mb: 1, fontSize: "0.62rem" }}
        >
          Workspace
        </Typography>
      )}
      <List disablePadding sx={{ display: "flex", flexDirection: "column", gap: 0.6 }}>
        {NAV_ITEMS.map((item) => {
          const active = item.match(location.pathname);
          return (
            <Tooltip key={item.to} title={compact ? item.label : ""} placement="right" disableHoverListener={!compact}>
              <ListItemButton
                component={NavLink}
                to={item.to}
                onClick={onNavigate}
                selected={active}
                aria-label={item.label}
                sx={{
                  borderRadius: 1,
                  ...(compact
                    ? {
                        width: 38,
                        height: 38,
                        minWidth: 38,
                        alignSelf: "center",
                        p: 0,
                      }
                    : { width: "100%", px: 1.5, py: 1.15 }),
                  justifyContent: compact ? "center" : "flex-start",
                  color: active ? sidebar.text : sidebar.mutedText,
                  bgcolor: active ? sidebar.activeBg : "transparent",
                  "&.Mui-selected": {
                    bgcolor: sidebar.activeBg,
                    "&:hover": { bgcolor: sidebar.activeBgHover },
                  },
                  "&:hover": { bgcolor: sidebar.hoverBg, color: sidebar.hoverText },
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: compact ? 0 : 36,
                    justifyContent: "center",
                    color: active ? sidebar.iconActive : sidebar.icon,
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                {compact ? null : (
                  <>
                    <ListItemText
                      primary={item.label}
                      primaryTypographyProps={{ fontWeight: active ? 700 : 550, fontSize: "0.93rem" }}
                    />
                    {active ? (
                      <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: sidebar.activeDot, boxShadow: `0 0 10px ${sidebar.activeDot}` }} />
                    ) : null}
                  </>
                )}
              </ListItemButton>
            </Tooltip>
          );
        })}
      </List>

      <Box sx={{ flexGrow: 1 }} />
      <Box sx={{ px: compact ? 0 : 1, pb: 1 }}>
        <ThemeToggle compact={compact} />
      </Box>
      <Divider sx={{ borderColor: sidebar.divider, my: compact ? 1.5 : 2 }} />
      <Box sx={{ px: compact ? 0 : 1.25, pb: 0.5 }}>
        <StackInfo compact={compact} />
      </Box>
    </Box>
  );
}

function StackInfo({ compact = false }: { compact?: boolean }) {
  const sidebar = useAppTokens().sidebar;
  if (compact) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center" }}>
        <Tooltip
          title="Local workspace. Historical data & projections are for analysis, not investment advice."
          placement="right"
        >
          <Box
            role="img"
            aria-label="Local workspace information"
            sx={{
              width: 30,
              height: 30,
              borderRadius: 1,
              display: "grid",
              placeItems: "center",
              color: sidebar.infoIcon,
              bgcolor: sidebar.infoIconBg,
            }}
          >
            <InfoOutlinedIcon sx={{ fontSize: 17 }} />
          </Box>
        </Tooltip>
      </Box>
    );
  }
  return (
    <Box>
      <Tooltip title="Everything runs on your machine with Docker Compose. No account is needed.">
        <Chip
          label="Local workspace"
          size="small"
          sx={{
            bgcolor: sidebar.chipBg,
            color: sidebar.chipText,
            border: `1px solid ${sidebar.chipBorder}`,
            mb: 1.25,
          }}
        />
      </Tooltip>
      <Typography sx={{ color: sidebar.disclaimer, fontSize: "0.7rem", lineHeight: 1.5 }}>
        Historical data & projections are for analysis, not investment advice.
      </Typography>
    </Box>
  );
}

export default function Layout() {
  const muiTheme = useTheme();
  const tokens = useAppTokens();
  const isMobile = useMediaQuery(muiTheme.breakpoints.down("md"));
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh" }}>
      {isMobile ? (
        <>
          <AppBar
            position="sticky"
            color="transparent"
            sx={{
              bgcolor: tokens.mobileAppBarBg,
              backdropFilter: "blur(14px)",
              borderBottom: "1px solid",
              borderColor: "divider",
              boxShadow: "none",
            }}
          >
            <Toolbar sx={{ gap: 1.5 }}>
              <IconButton edge="start" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
                <MenuIcon />
              </IconButton>
              <ShowChartRoundedIcon color="primary" />
              <Typography fontWeight={800} letterSpacing="-0.02em" sx={{ flexGrow: 1 }}>
                Portsim
              </Typography>
              <ThemeToggle surface="appbar" />
            </Toolbar>
          </AppBar>
          <Drawer
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            PaperProps={{ sx: { width: DRAWER_WIDTH, border: 0 } }}
          >
            <DrawerContent onNavigate={() => setMobileOpen(false)} />
          </Drawer>
        </>
      ) : (
        <Drawer
          variant="permanent"
          sx={{
            width: RAIL_WIDTH,
            flexShrink: 0,
            "& .MuiDrawer-paper": {
              width: RAIL_WIDTH,
              boxSizing: "border-box",
              border: 0,
              overflowX: "hidden",
            },
          }}
        >
          <DrawerContent compact />
        </Drawer>
      )}

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          ml: { md: 0 },
          px: { xs: 2, sm: 3, lg: 4.5 },
          py: { xs: 2.5, md: 4 },
        }}
      >
        <Box sx={{ maxWidth: 1440, mx: "auto" }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
