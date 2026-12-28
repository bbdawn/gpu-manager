import { useState } from "react";
import { Bar, Button, DataTable, Dim, KV, L, Note, Num, Page, Panel, Split, Status, Tiles, Toolbar } from "@/components";
import { useScope } from "@/layout/scope";
import { datacenterOf, hostOf, hostsIn, racks, useInfra, type Rack } from "@/mocks/infra";
import ui from "@/components/ui.module.css";
import { allSwitches, type SwitchInfo, type SwitchPort } from "@/mocks/oob";
import { DeviceForm } from "./InfraForms";

const healthLabel = { ok: "정상", warn: "주의", bad: "장애" } as const;
const roleLabel: Record<SwitchPort["role"], string> = { host: "Host", storage: "스토리지", bmc: "BMC", uplink: "업링크" };

/** Rack 에 등록한 스위치 또는 스토리지를 전 Rack 에서 모아 보여준다. 헤더의 조회 범위를 따른다. */
export default function RackDevicesPage({ kind }: { kind: "switch" | "storage" }) {
  const scope = useScope();
  useInfra();
  const [adding, setAdding] = useState(false);
  const inScope = (r: Rack) => (scope.datacenter === "all" || r.datacenter === scope.datacenter) && (scope.zone === "all" || r.zone === scope.zone);
  const title = kind === "switch" ? "스위치" : "스토리지";
  return (
    <Page
      title={title}
      actions={
        <Button variant="primary" icon="add" onClick={() => setAdding(true)}>
          {`${title} 등록`}
        </Button>
      }
    >
      <DeviceForm key={String(adding)} open={adding} kind={kind} onClose={() => setAdding(false)} />
      {kind === "switch" ? <Switches inScope={inScope} /> : <Storage inScope={inScope} />}
    </Page>
  );
}

/** 스위치: 등록 정보에 SNMP(포트 상태, 트래픽, 온도)와 LLDP(포트별 이웃 장비) 수집 값을 더해 보여준다. */
function Switches({ inScope }: { inScope: (r: Rack) => boolean }) {
  const list = allSwitches(inScope);
  const [picked, setPicked] = useState<string | null>(null);
  const sw = list.find((x) => x.name === picked) ?? list.find((x) => x.health !== "ok") ?? list[0];
  const up = (ports: SwitchPort[]) => ports.filter((p) => p.up).length;
  const uplinks = list.flatMap((x) => x.ports.filter((p) => p.role === "uplink"));
  return (
    <>
      <Tiles
        items={[
          { label: "스위치", value: String(list.length) },
          { label: "확인 필요", value: String(list.filter((x) => x.health !== "ok").length), kind: list.some((x) => x.health !== "ok") ? "warn" : undefined },
          { label: "연결된 포트 (Up / 연결)", value: `${up(list.flatMap((x) => x.ports))} / ${list.reduce((n, x) => n + x.ports.length, 0)}` },
          { label: "업링크 (Up / 전체)", value: `${up(uplinks)} / ${uplinks.length}`, kind: up(uplinks) < uplinks.length ? "warn" : undefined },
          { label: "전체 트래픽 (수신)", value: `${list.reduce((n, x) => n + x.inGbps, 0).toFixed(1)} Gbps` },
        ]}
      />
      {list.length === 0 || !sw ? (
        <Panel title="조회 범위에 등록된 스위치가 없습니다">
          <Note>스위치 등록에서 Rack과 U 위치를 지정해 추가해 주세요.</Note>
        </Panel>
      ) : (
        <Split
          side={
            <Panel title={sw.name}>
              {sw.issue && <Note kind="red">{sw.issue}</Note>}
              <KV
                labelWidth={80}
                items={[
                  ["모델", sw.model],
                  ["사양", sw.spec ?? <Dim>미지정</Dim>],
                  ["펌웨어", sw.firmware],
                  ["위치", <L to={`/racks/${sw.rack.id}`}>{`Rack ${sw.rack.id} · U${sw.device.u}`}</L>],
                  ["온도", `${sw.tempC}℃`],
                  ["트래픽", `수신 ${sw.inGbps} · 송신 ${sw.outGbps} Gbps`],
                  ["포트", `${sw.ports.length} 연결 · ${sw.totalPorts - sw.ports.length} 비어 있음`],
                ]}
              />
              <PortMap sw={sw} />
              <DataTable
                minWidth={330}
                pageSize={20}
                columns={[
                  { name: "포트", weight: 20 },
                  { name: "링크", weight: 20 },
                  { name: "이웃 장비 (LLDP)", weight: 60 },
                ]}
                rows={sw.ports.map((p) => [
                  <Num>{p.port}</Num>,
                  <Status kind={p.up ? "ok" : "bad"}>{p.up ? "Up" : "Down"}</Status>,
                  <>
                    {p.role === "host" || p.role === "bmc" ? (
                      hostOf(p.neighbor ?? "") ? (
                        <L to={`/hosts/${p.neighbor}`}>{p.neighbor}</L>
                      ) : (
                        p.neighbor
                      )
                    ) : (
                      p.neighbor
                    )}{" "}
                    <Dim>{`${p.neighborPort} · ${roleLabel[p.role]}`}</Dim>
                  </>,
                ])}
              />
            </Panel>
          }
        >
          <Panel label="스위치 목록">
            <Toolbar placeholder="스위치 이름, Rack 또는 사양을 입력해 주세요." chips={["전체", "주의"]} />
            <DataTable
              minWidth={860}
              pageSize={20}
              selected={list.indexOf(sw)}
              onSelect={(i) => setPicked(list[i].name)}
              columns={[
                { name: "이름", weight: 14 },
                { name: "사양", weight: 11 },
                { name: "위치", weight: 15 },
                { name: "Rack", weight: 7 },
                { name: "포트 (Up / 연결)", weight: 18 },
                { name: "업링크", weight: 8, align: "right" },
                { name: "수신 / 송신 Gbps", weight: 15, align: "right" },
                { name: "상태", weight: 12 },
              ]}
              rows={list.map((x) => {
                const ul = x.ports.filter((p) => p.role === "uplink");
                return [
                  x.name,
                  x.spec ?? <Dim>미지정</Dim>,
                  `${datacenterOf(x.rack.datacenter)?.name} · ${x.rack.zone}`,
                  <L to={`/racks/${x.rack.id}`}>{x.rack.id}</L>,
                  <Bar
                    value={x.ports.length ? Math.round((up(x.ports) * 100) / x.ports.length) : 0}
                    tone={up(x.ports) < x.ports.length ? "warn" : "default"}
                    width={48}
                    label={`${up(x.ports)} / ${x.ports.length}`}
                  />,
                  <Num>{`${up(ul)} / ${ul.length}`}</Num>,
                  <Num>{`${x.inGbps} / ${x.outGbps}`}</Num>,
                  <Status kind={x.health}>{healthLabel[x.health]}</Status>,
                ];
              })}
            />
            <Note>이름·사양·위치는 Rack에 등록한 값이고, 포트 상태·트래픽·온도는 SNMP로, 포트별 이웃 장비는 LLDP로 수집한 값입니다.</Note>
          </Panel>
        </Split>
      )}
    </>
  );
}

/** 스위치 앞면의 포트 배치대로 링크 상태를 그린다. 홀수 포트가 윗줄, 짝수 포트가 아랫줄이다. */
function PortMap({ sw }: { sw: SwitchInfo }) {
  const byNumber = new Map(sw.ports.map((p) => [Number(p.port.split("/")[1]), p]));
  return (
    <>
      <div
        className={ui.ports}
        role="img"
        aria-label={`${sw.name} 포트 ${sw.totalPorts}개 중 Up ${sw.ports.filter((p) => p.up).length}, Down ${sw.ports.filter((p) => !p.up).length}`}
      >
        {Array.from({ length: sw.totalPorts }, (_, i) => {
          const p = byNumber.get(i + 1);
          const cls = [
            ui.port,
            p ? (p.up ? ui["port-up"] : ui["port-down"]) : "",
            p?.role === "uplink" ? ui.portUplink : "",
            i % 8 >= 6 && i < sw.totalPorts - 2 ? ui.portGap : "",
          ].join(" ");
          return (
            <span
              key={i}
              className={cls}
              title={p ? `${p.port} · ${p.up ? "Up" : "Down"} · ${p.neighbor} ${p.neighborPort ?? ""}` : `포트 ${i + 1} · 비어 있음`}
            />
          );
        })}
      </div>
      <ul className={ui.portLegend} aria-label="포트 범례">
        <li>
          <span className={`${ui.port} ${ui["port-up"]}`} />
          Up
        </li>
        <li>
          <span className={`${ui.port} ${ui["port-down"]}`} />
          Down
        </li>
        <li>
          <span className={ui.port} />
          비어 있음
        </li>
        <li>
          <span className={`${ui.port} ${ui["port-up"]} ${ui.portUplink}`} />
          업링크
        </li>
      </ul>
    </>
  );
}

function Storage({ inScope }: { inScope: (r: Rack) => boolean }) {
  const list = racks
    .filter(inScope)
    .flatMap((r) =>
      r.devices.filter((d) => d.kind === "storage").map((d) => ({ rack: r, d, name: d.label.split(" · ")[0], spec: d.label.split(" · ")[1] ?? d.note })),
    );
  const specs = [...new Set(list.map((x) => x.spec?.split(" ")[0] || "미지정"))];
  return (
    <>
      <Tiles
        items={[
          { label: "스토리지", value: String(list.length) },
          { label: "스토리지가 있는 Rack", value: String(new Set(list.map((x) => x.rack.id)).size) },
          { label: "차지한 공간", value: `${list.reduce((n, x) => n + x.d.size, 0)} U` },
          { label: "방식", value: String(specs.length), sub: specs.join(", ") },
        ]}
      />
      <Panel label="스토리지 목록">
        <Toolbar placeholder="스토리지 이름, Rack 또는 사양을 입력해 주세요." chips={["전체"]} />
        <DataTable
          minWidth={860}
          pageSize={20}
          columns={[
            { name: "이름", weight: 18 },
            { name: "사양", weight: 22 },
            { name: "데이터센터 · 구역", weight: 18 },
            { name: "Rack", weight: 9 },
            { name: "U 위치", weight: 10, align: "right" },
            { name: "크기", weight: 8, align: "right" },
            { name: "같은 Rack의 Host", weight: 15, align: "right" },
          ]}
          rows={list.map(({ rack, d, name, spec }) => [
            name,
            spec ?? <Dim>미지정</Dim>,
            `${datacenterOf(rack.datacenter)?.name} · ${rack.zone}`,
            <L to={`/racks/${rack.id}`}>{rack.id}</L>,
            <Num>{d.size > 1 ? `U${d.u}-${d.u + d.size - 1}` : `U${d.u}`}</Num>,
            <Num>{`${d.size}U`}</Num>,
            <Num>{String(hostsIn(rack.id).length)}</Num>,
          ])}
        />
        {list.length === 0 && <Note>조회 범위에 등록된 스토리지가 없습니다.</Note>}
        <Note>Rack에 등록한 값입니다. 사용량, 디스크 상태, IOPS는 스토리지 장비의 수집 경로가 정해지면 추가합니다.</Note>
      </Panel>
    </>
  );
}
