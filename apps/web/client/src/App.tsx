import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import Layout from "./components/Layout";
import { NotFoundPanel } from "./components/Feedback";
import PortfoliosPage from "./pages/PortfoliosPage";
import PortfolioLayout from "./pages/PortfolioLayout";
import DashboardPage from "./pages/DashboardPage";
import PerformancePage from "./pages/PerformancePage";
import ExposurePage from "./pages/ExposurePage";
import RebalancePage from "./pages/RebalancePage";
import HoldingsDataPage from "./pages/HoldingsDataPage";
import SavingsTargetPage from "./pages/SavingsTargetPage";
import ComparePage from "./pages/ComparePage";
import DataPage from "./pages/DataPage";

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Navigate to="/portfolios" replace /> },
      { path: "/portfolios", element: <PortfoliosPage /> },
      {
        path: "/portfolios/:id",
        element: <PortfolioLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "performance", element: <PerformancePage /> },
          { path: "exposure", element: <ExposurePage /> },
          { path: "rebalance", element: <RebalancePage /> },
          { path: "holdings", element: <HoldingsDataPage /> },
          { path: "savings-target", element: <SavingsTargetPage /> },
        ],
      },
      { path: "/compare", element: <ComparePage /> },
      { path: "/data", element: <DataPage /> },
      {
        path: "*",
        element: <NotFoundPanel title="Page not found" description="The page you were looking for does not exist." />,
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
