import { useState } from "react";
import {
  Bar,
  Button,
  Checklist,
  DataTable,
  Dim,
  EntityItem,
  IconButton,
  L,
  Note,
  Page,
  Panel,
  RackCard,
  Split,
  Status,
  Tag,
  Tiles,
  Zone,
  Zones,
} from "@/components";
import { useScope } from "@/layout/scope";
import { datacenters, hosts, hostsIn, racks, useInfra } from "@/mocks/infra";
import { DatacenterForm, RackForm } from "./InfraForms";

const healthLabel = { ok: "정상", warn: "주의", bad: "장애" } as const;
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

/** 최상위 단위. 데이터센터 → 구역 → Rack 으로 내려간다. 헤더의 조회 범위를 따른다. */
export default function DatacenterPage() {
  const scope = useScope();
  useInfra();
  const [form, setForm] = useState<{ kind: "datacenter" | "rack"; id?: string } | null>(null);
  const dcs = datacenters.filter((d) => scope.datacenter === "all" || d.id === scope.datacenter);
  const inScope = racks.filter((r) => dcs.some((d) => d.id === r.datacenter) && (scope.zone === "all" || r.zone === scope.zone));
  const scopedHosts = hosts.filter((h) => inScope.some((r) => r.id === h.rack));
  const power = sum(inScope.map((r) => r.powerKw));
  const powerCap = sum(inScope.map((r) => r.powerCapKw));

  return (
    <Page
      title="데이터센터 · Rack"
      actions={
        <>
          <Button onClick={() => setForm({ kind: "datacenter" })}>데이터센터 등록</Button>
          <Button variant="primary" icon="add" onClick={() => setForm({ kind: "rack" })}>
            Rack 등록
          </Button>
        </>
      }
    >
      <DatacenterForm key={`dc-${form?.id}`} open={form?.kind === "datacenter"} id={form?.id} onClose={() => setForm(null)} />
      <RackForm key={`rack-${form?.id}`} open={form?.kind === "rack"} id={form?.id} onClose={() => setForm(null)} />
      <Tiles
        items={[
          { label: "데이터센터", value: String(dcs.length) },
          { label: "구역", value: String(new Set(inScope.map((r) => r.datacenter + r.zone)).size) },
          { label: "Rack", value: String(inScope.length) },
          { label: "Host", value: String(scopedHosts.length) },
          { label: "물리 GPU", value: String(sum(scopedHosts.map((h) => h.gpus))) },
          { label: "전력", value: `${power.toFixed(1)} kW`, sub: `계약 ${powerCap} kW 중 ${powerCap ? Math.round((power * 100) / powerCap) : 0}%` },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="확인 필요 Rack">
              <Checklist
                items={inScope
                  .filter((r) => r.health !== "ok")
                  .map((r) => ({ state: r.health === "bad" ? "bad" : "warn", text: <L to={`/racks/${r.id}`}>{`Rack ${r.id}`}</L>, sub: r.note }))}
              />
            </Panel>
            <Panel title="데이터센터">
              <div>
                {dcs.map((d) => (
                  <EntityItem
                    key={d.id}
                    title={d.name}
                    sub={d.location}
                    action={<IconButton icon="edit" label={`${d.name} 수정`} onClick={() => setForm({ kind: "datacenter", id: d.id })} />}
                  >
                    {d.zones.map((z) => (
                      <Tag key={z}>{`${z} · Rack ${racks.filter((r) => r.datacenter === d.id && r.zone === z).length}`}</Tag>
                    ))}
                  </EntityItem>
                ))}
              </div>
            </Panel>
            <Note>Rack의 전력과 온도는 BMC·PDU 수집 값입니다. 장비 위치는 직접 등록한 값입니다.</Note>
          </>
        }
      >
        <Panel title="Rack 배치">
          <Zones>
            {dcs.flatMap((d) =>
              d.zones
                .filter((z) => scope.zone === "all" || z === scope.zone)
                .map((z) => (
                  <Zone key={d.id + z} title={`${d.name} · ${z}`}>
                    {inScope
                      .filter((r) => r.datacenter === d.id && r.zone === z)
                      .map((r) => (
                        <RackCard key={r.id} rack={r} />
                      ))}
                    {!inScope.some((r) => r.datacenter === d.id && r.zone === z) && <Dim>등록된 Rack 없음</Dim>}
                  </Zone>
                )),
            )}
          </Zones>
        </Panel>
        <Panel title="Rack 목록">
          <DataTable
            minWidth={860}
            columns={[
              { name: "Rack", weight: 9 },
              { name: "데이터센터 · 구역", weight: 16 },
              { name: "Host", weight: 7, align: "right" },
              { name: "GPU", weight: 7, align: "right" },
              { name: "전력", weight: 19 },
              { name: "흡기 / 배기", weight: 13, align: "right" },
              { name: "업링크", weight: 9, align: "right" },
              { name: "상태", weight: 10 },
            ]}
            rows={inScope.map((r) => {
              const pct = Math.round((r.powerKw * 100) / r.powerCapKw);
              return [
                <L to={`/racks/${r.id}`}>{r.id}</L>,
                `${datacenters.find((d) => d.id === r.datacenter)?.name} · ${r.zone}`,
                String(hostsIn(r.id).length),
                String(sum(hostsIn(r.id).map((h) => h.gpus))),
                <Bar value={pct} tone={pct >= 85 ? "warn" : "default"} width={64} label={`${r.powerKw} / ${r.powerCapKw} kW`} />,
                r.inletC ? `${r.inletC}℃ / ${r.exhaustC}℃` : <Dim>수집 전</Dim>,
                `${r.uplinks[0]} / ${r.uplinks[1]}`,
                <Status kind={r.health}>{healthLabel[r.health]}</Status>,
              ];
            })}
          />
        </Panel>
      </Split>
    </Page>
  );
}
