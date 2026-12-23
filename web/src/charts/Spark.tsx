import { lazy, Suspense, useMemo } from "react";
import type { Tone } from "@/components/primitives";
import s from "@/components/ui.module.css";

// ECharts 는 차트가 있는 화면에서만 내려받는다.
const EChart = lazy(() => import("./EChart"));

const toneColor: Record<Tone, string> = { default: "#1d80f8", ok: "#1e8a1e", warn: "#eb861a", bad: "#bd1727" };

/** 최근 24시간 추이를 보여주는 작은 선 그래프. */
export function Spark({ values, tone = "default", label, unit = "" }: { values: number[]; tone?: Tone; label: string; unit?: string }) {
  const color = toneColor[tone];
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 2, right: 6, top: 6, bottom: 4 },
      xAxis: { type: "category", show: false, boundaryGap: false, data: values.map((_, i) => i) },
      yAxis: { type: "value", scale: true, axisLabel: { show: false }, splitNumber: 3, splitLine: { lineStyle: { color: "#e2e3e5" } } },
      tooltip: { trigger: "axis", formatter: (p: { value: number }[]) => `${p[0].value}${unit}`, confine: true },
      series: [{ type: "line", data: values, showSymbol: false, lineStyle: { color, width: 2 }, itemStyle: { color }, areaStyle: { color, opacity: 0.12 } }],
    }),
    [values, color, unit],
  );
  return (
    <div className={s.spark}>
      <div className={s.sparkHead}>
        <span className={s.dim}>{label}</span>
        <span className={s.sparkValue}>
          {values[values.length - 1]}
          {unit}
        </span>
      </div>
      <Suspense fallback={<div className={s.sparkChart} />}>
        <EChart option={option} className={s.sparkChart} label={`${label} 추이`} />
      </Suspense>
      <div className={s.sparkAxis}>
        <span>24시간 전</span>
        <span>현재</span>
      </div>
    </div>
  );
}
