import { usePortfolioOutlet } from "./PortfolioLayout";
import PerformancePanel from "./dashboard/PerformancePanel";

export default function PerformancePage() {
  const { portfolio } = usePortfolioOutlet();
  return <PerformancePanel portfolio={portfolio} />;
}
