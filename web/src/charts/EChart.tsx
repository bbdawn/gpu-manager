import { useEffect, useRef } from "react";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

// 쓰는 차트만 등록한다. 새 종류가 필요하면 여기에 추가한다.
echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

/** ECharts 를 감싼 유일한 컴포넌트. 크기 변경 대응과 정리를 여기서 한다. */
export default function EChart({ option, className, label }: { option: EChartsCoreOption; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const instance = echarts.init(ref.current);
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, true);
  }, [option]);

  return <div ref={ref} className={className} role="img" aria-label={label} />;
}
