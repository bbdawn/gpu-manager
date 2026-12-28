// 표 옆에 두는 작은 시각 자료: 가로 막대 목록, Host 한 대의 GPU 칸 줄.
import type { ReactNode } from "react";
import { allGpus } from "@/mocks/gpus";
import s from "./ui.module.css";

export type HBar = { label: ReactNode; value: number; text: string; rest?: boolean };

/** 항목별 크기를 한 가지 색의 가로 막대로 비교한다. rest 는 "여유"처럼 나머지를 뜻하는 회색 막대다. */
export function HBars({ items, max, label }: { items: HBar[]; max: number; label: string }) {
  return (
    <ul className={s.hbars} aria-label={label}>
      {items.map((it, i) => (
        <li key={i} className={s.hbar}>
          <span className={s.hbarLabel}>{it.label}</span>
          <span className={s.hbarTrack}>
            <span className={`${s.hbarFill} ${it.rest ? s.hbarRest : ""}`} style={{ width: `${Math.max(1, Math.min(100, (it.value * 100) / max))}%` }} />
          </span>
          <span className={s.hbarText}>{it.text}</span>
        </li>
      ))}
    </ul>
  );
}

const step = (v: number) => [20, 40, 60, 80].filter((e) => v >= e).length;

/** Host 한 대의 GPU 를 작은 칸으로 늘어놓는다. 진하기는 사용률, 모서리 표식은 주의·장애다. */
export function MiniGpus({ host }: { host: string }) {
  const cards = allGpus().filter((g) => g.host === host);
  const issues = cards.filter((g) => g.issue).length;
  return (
    <span className={s.fleetMini} role="img" aria-label={`GPU ${cards.length}장의 사용률${issues ? `, 확인 필요 ${issues}장` : ""}`}>
      {cards.map((g) => (
        <span
          key={g.index}
          className={`${s.fleetMiniCell} ${g.hidden ? s.fleetNa : s[`fleet-${step(g.util)}`]} ${g.issue ? s[`fleetMini-${g.issue[0]}`] : ""}`}
          title={`GPU ${g.index} · ${g.hidden ? "측정 불가" : `사용률 ${g.util}%`}${g.issue ? ` · ${g.issue[1]}` : ""}`}
        />
      ))}
    </span>
  );
}
