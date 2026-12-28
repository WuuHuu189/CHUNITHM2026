import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

interface EChartProps {
  option: EChartsOption;
  height: number;
  exportMode?: boolean;
  className?: string;
}

export function EChart({ option, height, exportMode = false, className = "" }: EChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, {
      renderer: "svg",
      width: ref.current.clientWidth || 640,
      height,
    });
    chartRef.current = chart;
    chart.setOption(
      {
        ...option,
        animation: exportMode ? false : option.animation,
      },
      true,
    );
    const observer = new ResizeObserver(() => {
      if (!ref.current || exportMode) return;
      chart.resize({ width: ref.current.clientWidth, height });
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [exportMode, height]);

  useEffect(() => {
    chartRef.current?.setOption(
      {
        ...option,
        animation: exportMode ? false : option.animation,
      },
      true,
    );
  }, [exportMode, option]);

  return (
    <div
      ref={ref}
      className={`echart ${className}`}
      style={{ height, width: "100%" }}
      role="img"
      aria-label="年度报告数据图表"
    />
  );
}
