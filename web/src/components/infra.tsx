import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import type { Rack, RackDevice } from "@/mocks/infra";
import { hostOf, hostsIn, unitsOf } from "@/mocks/infra";
import { Bar, Status } from "./primitives";
import { ART_U, PanelArt, PduArt, ServerArt, StorageArt, SwitchArt } from "./rackArt";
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

const U = ART_U;

/** 마우스를 올리면 뜨는 장비 상세. */
const Tip = ({ title, rows }: { title: string; rows: [string, ReactNode][] }) => (
  <span className={s.cabTip} role="tooltip">
    <strong>{title}</strong>
    {rows.map(([k, v]) => (
      <span key={k} className={s.cabTipRow}>
        <span>{k}</span>
        <span>{v}</span>
      </span>
    ))}
  </span>
);

const split = (label: string) => label.split(" · ");

/** 축소 랙 안의 장비 한 대. 종류마다 실제 앞면을 본뜬 모양으로 그린다. */
function Unit({ d }: { d: RackDevice }) {
  const [name, spec] = split(d.label);
  const pos = `U${d.u}${d.size > 1 ? `-${d.u + d.size - 1}` : ""}`;
  if (d.kind === "gpu") {
    const host = d.host ? hostOf(d.host) : undefined;
    if (!host) return <PanelArt units={d.size} />;
    // GPU 별 할당 값은 없으므로 Host 의 할당률만큼 표시등을 켠다.
    const busy = host.capacity ? Math.round((host.gpus * host.allocated) / host.capacity) : 0;
    return (
      // 같은 Host 로 가는 링크가 설명선에 있으므로, 그림 쪽은 보조 기술과 Tab 순서에서 뺀다.
      <Link to={`/hosts/${host.name}`} className={s.cabDev} tabIndex={-1} aria-hidden="true">
        <ServerArt units={d.size} gpus={host.gpus} busy={busy} health={host.health} />
        <Tip
          title={host.name}
          rows={[
            ["위치", pos],
            ["서버", host.model],
            ["GPU", `${host.gpuModel} × ${host.gpus}`],
            ["할당", `${host.allocated} / ${host.capacity}`],
            ["전력", `${(host.powerW / 1000).toFixed(1)} kW`],
            ["상태", <Status kind={host.health}>{host.issue ?? healthLabel[host.health]}</Status>],
          ]}
        />
      </Link>
    );
  }
  const lff = /SAS|12베이|LFF/.test(`${d.label} ${d.note ?? ""}`);
  return (
    <span className={s.cabDev}>
      {d.kind === "switch" ? (
        <SwitchArt units={d.size} />
      ) : d.kind === "storage" ? (
        <StorageArt units={d.size} lff={lff} />
      ) : d.kind === "pdu" ? (
        <PduArt units={d.size} />
      ) : (
        <PanelArt units={d.size} />
      )}
      <Tip title={name} rows={[["위치", pos], ...((spec ?? d.note) ? ([["사양", spec ?? d.note]] as [string, ReactNode][]) : [])]} />
    </span>
  );
}

type Group = { kind: RackDevice["kind"]; top: number; bottom: number; devices: RackDevice[] };

/** 위아래로 붙어 있는 스위치·PDU 는 설명선 하나로 묶는다. 1U 장비마다 이름을 달면 글자가 겹치기 때문이다. */
function groupsOf(devices: RackDevice[]): Group[] {
  const out: Group[] = [];
  for (const d of [...devices].sort((a, b) => b.u - a.u)) {
    const last = out.at(-1);
    if (last && last.kind === d.kind && (d.kind === "switch" || d.kind === "pdu") && last.bottom === d.u + d.size) {
      last.bottom = d.u;
      last.devices.push(d);
    } else out.push({ kind: d.kind, top: d.u + d.size - 1, bottom: d.u, devices: [d] });
  }
  return out;
}

const kindLabel = { switch: "스위치", pdu: "PDU", storage: "스토리지", gpu: "GPU 서버", etc: "기타" } as const;

/** 랙 오른쪽에 붙는 설명선. 장비 이름과 핵심 수치를 그림 옆에서 바로 읽게 한다. */
function Callout({ g, dim }: { g: Group; dim: boolean }) {
  const first = g.devices[0];
  const host = first.host ? hostOf(first.host) : undefined;
  const many = g.devices.length > 1;
  const name = host ? host.name : many ? `${kindLabel[g.kind]} ${g.devices.length}` : split(first.label)[0];
  const sub = host
    ? `${host.gpuModel.split(" ")[0]} × ${host.gpus}`
    : many
      ? g.devices.map((d) => (split(d.label)[1] ?? split(d.label)[0]).split(" ")[0]).join("·")
      : (split(first.label)[1] ?? first.note);
  const rows = g.top - g.bottom + 1;
  return (
    <div className={`${s.cabNote} ${s[`cabNote-${g.kind}`]} ${dim ? s.cabDim : ""}`} style={{ bottom: (g.bottom - 1) * U, height: rows * U }}>
      {host ? (
        <Link to={`/hosts/${host.name}`} className={s.cabNoteName} title={host.issue ? `${healthLabel[host.health]}: ${host.issue}` : undefined}>
          {host.health !== "ok" && <span className={`${s.cabLed} ${s[`cabLed-${host.health}`]}`} aria-hidden="true" />}
          {name}
          {host.health !== "ok" && <span className="sr-only">{`(${healthLabel[host.health]}${host.issue ? `: ${host.issue}` : ""})`}</span>}
        </Link>
      ) : (
        <span className={s.cabNoteName}>{name}</span>
      )}
      {rows >= 3 && sub && (
        <span className={s.cabNoteSub} title={sub}>
          {sub}
        </span>
      )}
      {rows >= 4 && host && <span className={s.cabNoteSub}>{`할당 ${host.allocated} / ${host.capacity}`}</span>}
    </div>
  );
}

/** 새 GPU 서버 한 대를 넣는 데 필요한 공간과 전력. "여유 공간" 보기의 판정 기준이다. */
export const FIT = { units: 4, kw: 8 };

/** Rack 안의 비어 있는 연속 구간(U). */
function gapsOf(rack: Rack): { bottom: number; size: number }[] {
  const taken = new Set(rack.devices.flatMap((d) => Array.from({ length: d.size }, (_, i) => d.u + i)));
  const out: { bottom: number; size: number }[] = [];
  for (let u = 1; u <= unitsOf(rack); u++) {
    if (taken.has(u)) continue;
    const last = out.at(-1);
    if (last && last.bottom + last.size === u) last.size++;
    else out.push({ bottom: u, size: 1 });
  }
  return out;
}

const matches = (d: RackDevice, query: string) => `${d.label} ${d.note ?? ""}`.toLowerCase().includes(query);

/** 데이터센터 화면의 Rack 한 대. 실제 랙처럼 스위치, GPU 서버, 스토리지, PDU 를 U 위치에 맞춰 그린다. */
export function RackCabinet({ rack, query = "", view = "layout" }: { rack: Rack; query?: string; view?: "layout" | "free" }) {
  const units = unitsOf(rack);
  const power = rack.powerCapKw ? Math.round((rack.powerKw * 100) / rack.powerCapKw) : 0;
  const used = rack.devices.reduce((n, d) => n + d.size, 0);
  const q = query.trim().toLowerCase();
  const gaps = view === "free" ? gapsOf(rack).filter((g) => g.size >= FIT.units) : [];
  const spareKw = Math.round((rack.powerCapKw - rack.powerKw) * 10) / 10;
  const fits = gaps.length > 0 && spareKw >= FIT.kw;
  const marks = [units, ...[40, 30, 20, 10].filter((u) => u < units - 1), 1];
  return (
    <figure className={`${s.cab} ${q && !rack.devices.some((d) => matches(d, q)) && !rack.id.toLowerCase().includes(q) ? s.cabDim : ""}`}>
      <Link to={`/racks/${rack.id}`} className={s.cabName}>
        <strong>{rack.id}</strong>
        <Status kind={rack.health}>{healthLabel[rack.health]}</Status>
      </Link>
      <div className={s.cabBody}>
        <div className={s.cabRuler} style={{ height: units * U, marginBottom: 14 }} aria-hidden="true">
          {marks.map((u) => (
            <span key={u} style={{ bottom: (u - 1) * U }}>
              {u}
            </span>
          ))}
        </div>
        <div className={`${s.cabFrame} ${s[`cabFrame-${rack.health}`]}`}>
          <div className={s.cabPlate} aria-hidden="true">
            {rack.id}
          </div>
          <div className={s.cabBay} style={{ height: units * U }}>
            {rack.devices.map((d) => (
              <div
                key={d.u + d.label}
                className={`${s.cabSlot} ${(q && !matches(d, q)) || view === "free" ? s.cabDim : ""}`}
                style={{ bottom: (d.u - 1) * U, height: d.size * U }}
              >
                <Unit d={d} />
              </div>
            ))}
            {gaps.map((g) => (
              <div key={g.bottom} className={s.cabGap} style={{ bottom: (g.bottom - 1) * U, height: g.size * U }} />
            ))}
          </div>
        </div>
        <div className={s.cabNotes} style={{ height: units * U, marginBottom: 14 }}>
          {view === "free"
            ? gaps.map((g) => (
                <div key={g.bottom} className={`${s.cabNote} ${s.cabNoteFree}`} style={{ bottom: (g.bottom - 1) * U, height: g.size * U }}>
                  <span className={s.cabNoteName}>{`빈 공간 ${g.size}U`}</span>
                  <span className={s.cabNoteSub}>{`U${g.bottom}-${g.bottom + g.size - 1} · ${Math.floor(g.size / FIT.units)}대`}</span>
                </div>
              ))
            : groupsOf(rack.devices).map((g) => <Callout key={g.top} g={g} dim={q !== "" && !g.devices.some((d) => matches(d, q))} />)}
        </div>
      </div>
      <figcaption>
        <dl className={s.cabStats}>
          <dt>전력</dt>
          <dd>
            <Bar value={power} tone={power >= 85 ? "warn" : "default"} width={56} label={`${rack.powerKw} / ${rack.powerCapKw} kW`} />
          </dd>
          <dt>공간</dt>
          <dd>
            <Bar value={Math.round((used * 100) / units)} width={56} label={`${used} / ${units} U`} />
          </dd>
          {view === "free" && (
            <>
              <dt>여유</dt>
              <dd>
                <Status kind={fits ? "ok" : "off"}>
                  {fits ? `배치 가능 · 전력 ${spareKw} kW 남음` : gaps.length ? `전력 부족 · ${spareKw} kW 남음` : `연속 ${FIT.units}U 없음`}
                </Status>
              </dd>
            </>
          )}
          <dt>온도</dt>
          <dd>{rack.inletC ? <span className={s.cabAir}>{`흡기 ${rack.inletC}℃ → 배기 ${rack.exhaustC}℃`}</span> : <span className={s.dim}>수집 전</span>}</dd>
        </dl>
      </figcaption>
    </figure>
  );
}

/** 데이터센터 한 곳. 건물처럼 묶고 그 안에 구역(랙 열)을 놓는다. */
export const Hall = ({ name, location, summary, children }: { name: string; location: string; summary?: string; children: ReactNode }) => (
  <section className={s.hall}>
    <h3 className={s.hallTitle}>
      {name}
      <span>{location}</span>
      {summary && <span className={s.hallSum}>{summary}</span>}
    </h3>
    <div className={s.hallRows}>{children}</div>
  </section>
);

export const Halls = ({ children }: { children: ReactNode }) => <div className={s.halls}>{children}</div>;

/** 구역 하나. 랙이 한 줄로 서 있는 바닥으로 그린다. */
export const Aisle = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={s.aisle}>
    <span className={s.aisleTitle}>{title}</span>
    <div className={s.aisleRacks}>{children}</div>
  </div>
);

/** Rack 배치 위의 도구 줄: 장비 찾기, 보기 전환, 범례. */
export function FloorBar({
  query,
  onQuery,
  view,
  onView,
}: {
  query: string;
  onQuery: (q: string) => void;
  view: "layout" | "free";
  onView: (v: "layout" | "free") => void;
}) {
  return (
    <div className={s.floorBar}>
      <label className="sr-only" htmlFor="floor-search">
        장비 찾기
      </label>
      <input
        id="floor-search"
        type="search"
        className={s.search}
        placeholder="Host, 스위치, 스토리지 이름으로 위치 찾기"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
      />
      {(
        [
          ["layout", "장비 구성"],
          ["free", `여유 공간 (${FIT.units}U · ${FIT.kw} kW 서버 기준)`],
        ] as const
      ).map(([v, label]) => (
        <button key={v} type="button" className={`${s.filter} ${view === v ? s.filterOn : ""}`} aria-pressed={view === v} onClick={() => onView(v)}>
          {label}
        </button>
      ))}
      <FloorLegend />
    </div>
  );
}

const FloorLegend = () => (
  <ul className={s.floorLegend} aria-label="그림 범례">
    <li>
      <span className={s.legendArt} style={{ width: 52, height: ART_U }}>
        <SwitchArt />
      </span>
      스위치
    </li>
    <li>
      <span className={s.legendArt} style={{ width: 52, height: ART_U * 2 }}>
        <ServerArt units={2} gpus={4} busy={2} health="ok" />
      </span>
      GPU 서버 (초록 칸: 할당된 GPU)
    </li>
    <li>
      <span className={s.legendArt} style={{ width: 52, height: ART_U * 2 }}>
        <StorageArt units={2} lff={false} />
      </span>
      스토리지
    </li>
    <li>
      <span className={s.legendArt} style={{ width: 52, height: ART_U }}>
        <PduArt />
      </span>
      PDU
    </li>
    <li>
      <span className={`${s.cabLed} ${s["cabLed-ok"]}`} />
      정상
      <span className={`${s.cabLed} ${s["cabLed-warn"]}`} />
      주의
      <span className={`${s.cabLed} ${s["cabLed-bad"]}`} />
      장애
    </li>
  </ul>
);

export const Zones = ({ children }: { children: ReactNode }) => <div className={s.zones}>{children}</div>;

/** 구역 하나와 그 안의 Rack 카드. 구역들은 옆으로 나란히 놓인다. */
export const Zone = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={s.zone}>
    <h3 className={s.subTitle}>{title}</h3>
    <div className={s.zoneRacks}>{children}</div>
  </section>
);

function Device({ d }: { d: RackDevice }) {
  const host = d.host ? hostOf(d.host) : undefined;
  const lff = /SAS|12베이|LFF/.test(`${d.label} ${d.note ?? ""}`);
  const body = (
    <>
      <span className={s.rackDevArt}>
        {host ? (
          <ServerArt units={d.size} gpus={host.gpus} busy={host.capacity ? Math.round((host.gpus * host.allocated) / host.capacity) : 0} health={host.health} />
        ) : d.kind === "switch" ? (
          <SwitchArt units={d.size} />
        ) : d.kind === "storage" ? (
          <StorageArt units={d.size} lff={lff} />
        ) : d.kind === "pdu" ? (
          <PduArt units={d.size} />
        ) : (
          <PanelArt units={d.size} />
        )}
      </span>
      <span className={s.rackDevText}>
        <span>{d.label}</span>
        {d.note && <span className={s.rackDevNote}>{d.note}</span>}
      </span>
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
        <div key={r.top} className={s.rackSlot} role="listitem" style={{ minHeight: r.device ? Math.max(r.device.size * ART_U + 10, 26) : 22 }}>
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
