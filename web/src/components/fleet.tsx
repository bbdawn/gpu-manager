// 전 Host 의 GPU 를 한 칸씩 그리는 지도. 칸의 진하기는 고른 지표의 크기(한 가지 색의 5단계)이고,
// 상태(주의·장애)는 색이 아니라 칸 모서리의 표식 모양으로 따로 나타낸다.
import { useState } from "react";
import { Link } from "react-router";
import { allGpus, gpuPath, type GpuCard } from "@/mocks/gpus";
import { hosts } from "@/mocks/infra";
import s from "./ui.module.css";

export type FleetMetric = "util" | "mem" | "temp";

const metrics: Record<FleetMetric, { label: string; unit: string; value: (g: GpuCard) => number; edges: number[]; ends: [string, string] }> = {
  util: { label: "사용률", unit: "%", value: (g) => g.util, edges: [20, 40, 60, 80], ends: ["0%", "100%"] },
  mem: { label: "메모리", unit: "%", value: (g) => g.memPct, edges: [20, 40, 60, 80], ends: ["0%", "100%"] },
  temp: { label: "온도", unit: "℃", value: (g) => g.temp, edges: [50, 60, 70, 80], ends: ["50℃ 미만", "80℃ 이상"] },
};

const step = (v: number, edges: number[]) => edges.filter((e) => v >= e).length;
const hiddenLabel = { down: "연결 끊김", passthrough: "VM에 전달됨 (Passthrough)" } as const;

export function GpuFleetMap({ initial = "util", inScope = () => true }: { initial?: FleetMetric; inScope?: (host: string) => boolean }) {
  const [metric, setMetric] = useState<FleetMetric>(initial);
  const m = metrics[metric];
  const gpus = allGpus();
  const rows = hosts.filter((h) => inScope(h.name));
  return (
    <div className={s.fleet}>
      <div className={s.fleetBar}>
        <div role="group" aria-label="칸의 진하기로 볼 지표" className={s.fleetPick}>
          {(Object.keys(metrics) as FleetMetric[]).map((k) => (
            <button key={k} type="button" className={`${s.filter} ${k === metric ? s.filterOn : ""}`} aria-pressed={k === metric} onClick={() => setMetric(k)}>
              {metrics[k].label}
            </button>
          ))}
        </div>
        <ul className={s.fleetLegend} aria-label="범례">
          <li>
            {m.ends[0]}
            <span className={s.fleetRamp}>
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className={`${s.fleetSw} ${s[`fleet-${i}`]}`} />
              ))}
            </span>
            {m.ends[1]}
          </li>
          <li>
            <span className={`${s.fleetSw} ${s.fleetNa}`} />
            측정 불가
          </li>
          <li>
            <span className={`${s.fleetMark} ${s["fleetMark-warn"]}`} />
            주의
            <span className={`${s.fleetMark} ${s["fleetMark-bad"]}`} />
            장애
          </li>
        </ul>
      </div>
      <div className={s.fleetRows}>
        {rows.map((h) => {
          const cards = gpus.filter((g) => g.host === h.name);
          const seen = cards.filter((g) => !g.hidden);
          const mean = seen.length ? Math.round(seen.reduce((n, g) => n + m.value(g), 0) / seen.length) : null;
          return (
            <div key={h.name} className={s.fleetRow}>
              <Link to={`/hosts/${h.name}`} className={s.fleetHost}>
                {h.name}
              </Link>
              <span className={s.fleetModel}>{`${h.gpuModel.split(" ")[0]} · ${h.rack || "미지정"}`}</span>
              <div className={s.fleetCells}>
                {cards.map((g) => {
                  const v = m.value(g);
                  const text = g.hidden ? hiddenLabel[g.hidden] : `${m.label} ${v}${m.unit}`;
                  return (
                    <Link
                      key={g.index}
                      to={gpuPath(g.host, g.index)}
                      className={`${s.fleetCell} ${g.hidden ? s.fleetNa : s[`fleet-${step(v, m.edges)}`]}`}
                      aria-label={`${g.host} GPU ${g.index}, ${text}${g.issue ? `, ${g.issue[1]}` : ""}`}
                    >
                      {g.issue && <span className={`${s.fleetMark} ${s[`fleetMark-${g.issue[0]}`]} ${s.fleetMarkOn}`} />}
                      <span className={s.fleetTip} aria-hidden="true">
                        <strong>{`${g.host} · GPU ${g.index}`}</strong>
                        <span>{g.model}</span>
                        {g.hidden ? <span>{hiddenLabel[g.hidden]}</span> : <span>{`사용률 ${g.util}% · 메모리 ${g.memPct}% · ${g.temp}℃`}</span>}
                        <span>{`${g.mode} · ${g.alloc}`}</span>
                        {g.issue && <span>{g.issue[1]}</span>}
                      </span>
                    </Link>
                  );
                })}
              </div>
              <span className={s.fleetMean}>{mean === null ? "측정 불가" : `평균 ${mean}${m.unit}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
