import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import type { Rack, RackDevice } from "@/mocks/infra";
import { hostsIn } from "@/mocks/infra";
import { Bar, Status } from "./primitives";
import s from "./ui.module.css";

const healthLabel = { ok: "정상", warn: "주의", bad: "장애" } as const;

/** 데이터센터 화면의 Rack 한 칸. 누르면 Rack 상세로 간다. */
export function RackCard({ rack }: { rack: Rack }) {
  const hosts = hostsIn(rack.id);
  const gpus = hosts.reduce((n, h) => n + h.gpus, 0);
  const allocated = hosts.reduce((n, h) => n + h.allocated, 0);
  const capacity = hosts.reduce((n, h) => n + h.capacity, 0);
  const power = Math.round((rack.powerKw * 100) / rack.powerCapKw);
  return (
    <Link to={`/racks/${rack.id}`} className={s.rackCard}>
      <span className={s.rackCardHead}>
        <strong>{rack.id}</strong>
        <Status kind={rack.health}>{healthLabel[rack.health]}</Status>
      </span>
      <span className={s.dim}>{`Host ${hosts.length} · GPU ${gpus}`}</span>
      <dl className={s.rackMeter}>
        <dt>할당</dt>
        <dd>
          <Bar value={Math.round((allocated * 100) / capacity)} width={40} />
        </dd>
        <dt>전력</dt>
        <dd>
          <Bar value={power} tone={power >= 85 ? "warn" : "default"} width={40} label={`${rack.powerKw} kW`} />
        </dd>
      </dl>
      {rack.note && <span className={s.checkSub}>{rack.note}</span>}
    </Link>
  );
}

export const Zones = ({ children }: { children: ReactNode }) => <div className={s.zones}>{children}</div>;

/** 구역 하나와 그 안의 Rack 카드. 구역들은 옆으로 나란히 놓인다. */
export const Zone = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={s.zone}>
    <h3 className={s.subTitle}>{title}</h3>
    <div className={s.zoneRacks}>{children}</div>
  </section>
);

function Device({ d }: { d: RackDevice }) {
  const body = (
    <>
      <span>{d.label}</span>
      {d.note && <span className={s.rackDevNote}>{d.note}</span>}
    </>
  );
  const cls = `${s.rackDev} ${s[`rackDev-${d.kind}`] ?? ""}`;
  return d.host ? (
    <Link to={`/hosts/${d.host}`} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Rack 장비 배치도. 위에서부터 높은 U 순으로 그리고, 빈 구간은 한 줄로 접는다. */
export function RackElevation({ devices, units = 42 }: { devices: RackDevice[]; units?: number }) {
  const sorted = [...devices].sort((a, b) => b.u - a.u);
  const rows: { top: number; bottom: number; device?: RackDevice }[] = [];
  let cursor = units;
  for (const d of sorted) {
    const top = d.u + d.size - 1;
    if (top < cursor) rows.push({ top: cursor, bottom: top + 1 });
    rows.push({ top, bottom: d.u, device: d });
    cursor = d.u - 1;
  }
  if (cursor >= 1) rows.push({ top: cursor, bottom: 1 });
  return (
    <div className={s.rack} role="list" aria-label="장비 배치">
      {rows.map((r) => (
        <div key={r.top} className={s.rackSlot} role="listitem" style={{ minHeight: r.device ? Math.max(r.device.size * 18, 26) : 22 }}>
          <span className={s.rackU}>{r.top === r.bottom ? `U${r.top}` : `U${r.bottom}-${r.top}`}</span>
          {r.device ? <Device d={r.device} /> : <div className={`${s.rackDev} ${s["rackDev-empty"]}`}>{`비어 있음 (${r.top - r.bottom + 1}U)`}</div>}
        </div>
      ))}
    </div>
  );
}

/** Host 상세의 탭. 개요, 토폴로지, 네트워크·스토리지가 같은 Host 를 다룬다. */
export function HostTabs({ current }: { current: "overview" | "topology" | "devices" }) {
  const { hostId = "gpu-node-01" } = useParams();
  const tabs = [
    { key: "overview", label: "개요", to: `/hosts/${hostId}` },
    { key: "topology", label: "토폴로지", to: `/hosts/${hostId}/topology` },
    { key: "devices", label: "네트워크 · 스토리지", to: `/hosts/${hostId}/devices` },
  ] as const;
  return (
    <nav className={s.tabs} aria-label="Host 화면">
      {tabs.map((t) => (
        <Link key={t.key} to={t.to} className={`${s.tab} ${t.key === current ? s.tabOn : ""}`} aria-current={t.key === current ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** 등록한 항목 하나: 이름, 보조 설명, 오른쪽 끝의 동작, 아래의 부가 정보. */
export function EntityItem({ title, sub, action, children }: { title: string; sub?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className={s.entity}>
      <div className={s.entityHead}>
        <span className={s.entityTitle}>{title}</span>
        {sub && <span className={s.dim}>{sub}</span>}
        {action && <span className={s.entityAction}>{action}</span>}
      </div>
      {children && <div className={s.row}>{children}</div>}
    </div>
  );
}
