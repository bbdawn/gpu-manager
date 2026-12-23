import { useState } from "react";
import { useParams } from "react-router";
import {
  Bar,
  Button,
  DataTable,
  Dim,
  KV,
  L,
  Mono,
  Note,
  Page,
  Panel,
  RackElevation,
  Spark,
  Split,
  Status,
  Tiles,
  Tab,
  TabPanel,
  SubTitle,
  IconButton,
} from "@/components";
import { datacenterOf, hostsIn, rackOf, trailTo, unitsOf, useInfra } from "@/mocks/infra";
import { DeviceForm, RackForm } from "./InfraForms";

const inlet = [23, 23, 23, 24, 24, 24, 25, 25, 24, 24, 24, 25, 26, 26, 25, 25, 24, 24, 24, 24, 23, 24, 24, 24];

/** Rack 한 대: 장비 배치, 전력, 냉각, 네트워크. */
export default function RackDetailPage() {
  const { rackId = "" } = useParams();
  useInfra();
  const [form, setForm] = useState<"rack" | "device" | null>(null);
  const rack = rackOf(rackId);
  if (!rack) {
    return (
      <Page title="Rack을 찾을 수 없음" crumb={{ to: "/datacenter", label: "데이터센터 · Rack" }}>
        <Panel>
          <p>{rackId} Rack이 등록돼 있지 않습니다.</p>
        </Panel>
      </Page>
    );
  }
  const members = hostsIn(rack.id);
  const pct = Math.round((rack.powerKw * 100) / rack.powerCapKw);
  const half = rack.powerCapKw / 2;
  const a = +(rack.powerKw * 0.52).toFixed(1);
  const b = +(rack.powerKw - a).toFixed(1);
  const offset = rack.inletC - 24;

  return (
    <Page
      title={`Rack ${rack.id}`}
      trail={trailTo({ rack: rack.id })
        .slice(0, 2)
        .concat({ label: `Rack ${rack.id}` })}
      actions={<Button icon="refresh">새로 고침</Button>}
    >
      <RackForm open={form === "rack"} id={rack.id} onClose={() => setForm(null)} />
      <DeviceForm open={form === "device"} rack={rack.id} onClose={() => setForm(null)} />
      <Tiles
        items={[
          { label: "Host", value: String(members.length) },
          { label: "물리 GPU", value: String(members.reduce((n, h) => n + h.gpus, 0)) },
          { label: "전력", value: `${rack.powerKw} kW`, kind: pct >= 85 ? "warn" : "ok", sub: `용량 ${rack.powerCapKw} kW 중 ${pct}%` },
          { label: "흡기 온도", value: rack.inletC ? `${rack.inletC}℃` : "수집 전", kind: rack.inletC >= 27 ? "warn" : "ok", sub: "권장 18~27℃" },
          { label: "배기 온도", value: rack.exhaustC ? `${rack.exhaustC}℃` : "수집 전", sub: rack.inletC ? `ΔT ${rack.exhaustC - rack.inletC}℃` : undefined },
          { label: "업링크", value: `${rack.uplinks[0]} / ${rack.uplinks[1]}`, kind: rack.uplinks[0] < rack.uplinks[1] ? "warn" : "ok" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="장비 배치" actions={<IconButton icon="add" label="장비 추가" onClick={() => setForm("device")} />}>
              <RackElevation devices={rack.devices} units={unitsOf(rack)} />
            </Panel>
            <Panel title="Rack 정보" actions={<IconButton icon="edit" label="Rack 수정" onClick={() => setForm("rack")} />}>
              <KV
                labelWidth={88}
                items={[
                  ["데이터센터", datacenterOf(rack.datacenter)?.name],
                  ["구역", rack.zone],
                  ["규격", `${unitsOf(rack)}U · 600 × 1200 mm`],
                  ["전력 용량", `${rack.powerCapKw} kW (이중화)`],
                  ["냉각 방식", "후면 도어 열교환기"],
                ]}
              />
            </Panel>
          </>
        }
      >
        {rack.note && <Note kind={rack.health === "bad" ? "red" : "gray"}>{rack.note}</Note>}
        <TabPanel>
          <Tab label="Host · 전력">
            <DataTable
              minWidth={760}
              columns={[
                { name: "Host", weight: 16 },
                { name: "위치", weight: 10 },
                { name: "GPU", weight: 16 },
                { name: "할당", weight: 20 },
                { name: "전력", weight: 12, align: "right" },
                { name: "상태", weight: 26 },
              ]}
              rows={members.map((h) => [
                <L to={`/hosts/${h.name}`}>{h.name}</L>,
                `U${h.u}-${h.u + 3}`,
                `${h.gpuModel.split(" ")[0]} × ${h.gpus}`,
                <Bar value={Math.round((h.allocated * 100) / h.capacity)} width={64} label={`${h.allocated} / ${h.capacity}`} />,
                `${(h.powerW / 1000).toFixed(1)} kW`,
                <Status kind={h.health}>{h.issue ?? "정상"}</Status>,
              ])}
            />
            <SubTitle>전력</SubTitle>
            <DataTable
              minWidth={760}
              columns={[
                { name: "PDU", weight: 12 },
                { name: "부하", weight: 26 },
                { name: "L1", weight: 10, align: "right" },
                { name: "L2", weight: 10, align: "right" },
                { name: "L3", weight: 10, align: "right" },
                { name: "차단기 여유", weight: 14, align: "right" },
                { name: "상태", weight: 18 },
              ]}
              rows={[
                [
                  "PDU-A",
                  <Bar value={Math.round((a * 100) / half)} tone={a / half >= 0.85 ? "warn" : "default"} width={72} label={`${a} / ${half} kW`} />,
                  `${(a * 1.45).toFixed(1)} A`,
                  `${(a * 1.52).toFixed(1)} A`,
                  `${(a * 1.41).toFixed(1)} A`,
                  `${(half - a).toFixed(1)} kW`,
                  <Status kind={a / half >= 0.85 ? "warn" : "ok"}>{a / half >= 0.85 ? "부하 높음" : "정상"}</Status>,
                ],
                [
                  "PDU-B",
                  <Bar value={Math.round((b * 100) / half)} tone={b / half >= 0.85 ? "warn" : "default"} width={72} label={`${b} / ${half} kW`} />,
                  `${(b * 1.44).toFixed(1)} A`,
                  `${(b * 1.5).toFixed(1)} A`,
                  `${(b * 1.43).toFixed(1)} A`,
                  `${(half - b).toFixed(1)} kW`,
                  <Status kind={b / half >= 0.85 ? "warn" : "ok"}>{b / half >= 0.85 ? "부하 높음" : "정상"}</Status>,
                ],
              ]}
            />
            <Note>{`한쪽 PDU가 꺼져도 버티려면 Rack 전체 부하가 ${half} kW 이하여야 합니다. 현재 ${rack.powerKw} kW입니다.`}</Note>
          </Tab>
          <Tab label="냉각">
            <Spark label="흡기 온도" unit="℃" tone={rack.inletC >= 27 ? "warn" : "default"} values={inlet.map((v) => v + offset)} />
            <KV
              labelWidth={88}
              items={[
                ["흡기 / 배기", `${rack.inletC}℃ / ${rack.exhaustC}℃ (ΔT ${rack.exhaustC - rack.inletC}℃)`],
                ["습도", "44%"],
                ["GPU 최고 온도", members.length ? "79℃ (임계치 85℃)" : <Dim>없음</Dim>],
              ]}
            />
          </Tab>
          <Tab label="네트워크">
            <DataTable
              minWidth={760}
              columns={[
                { name: "스위치", weight: 18 },
                { name: "역할", weight: 14 },
                { name: "업링크", weight: 22 },
                { name: "포트 사용", weight: 18 },
                { name: "연결 Host", weight: 12, align: "right" },
                { name: "상태", weight: 16 },
              ]}
              rows={rack.devices
                .filter((d) => d.kind === "switch")
                .map((d, i) => {
                  const [name, speed = ""] = d.label.split(" · ");
                  const down = i === 0 && rack.uplinks[0] < rack.uplinks[1];
                  return [
                    <Mono>{name}</Mono>,
                    name.startsWith("mgmt") ? "관리망" : speed.includes("IB") ? "GPU 통신 (IB)" : "서비스 · 스토리지",
                    name.startsWith("mgmt") ? "1 / 1 · 10G" : `${down ? 1 : 2} / 2 · ${speed.split(" ")[0]}`,
                    <Bar value={name.startsWith("mgmt") ? 25 : 50} width={56} label={name.startsWith("mgmt") ? "12 / 48" : "16 / 32"} />,
                    String(members.length),
                    <Status kind={down ? "warn" : "ok"}>{down ? "업링크 1개 Down" : "정상"}</Status>,
                  ];
                })}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
