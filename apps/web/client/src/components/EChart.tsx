import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { Box } from "@mui/material";

interface EChartProps {
  option: echarts.EChartsOption;
  height?: number | string;
  onClick?: (params: unknown) => void;
  "aria-label"?: string;
}

export default function EChart({ option, height = 300, onClick, ...rest }: EChartProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !onClick) return;
    const handler = (params: unknown) => onClick(params);
    chart.on("click", handler);
    return () => {
      chart.off("click", handler);
    };
  }, [onClick]);

  return <Box ref={ref} sx={{ width: "100%", height }} role="img" aria-label={rest["aria-label"] ?? "Chart"} />;
}
