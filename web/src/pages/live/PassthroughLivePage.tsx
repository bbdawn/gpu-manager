// 실제 서버(gpu-server)에 연결된 Passthrough 화면. TUI 의 Passthrough 메뉴(장치 조회, Nova 설정 가이드)를 여러 노드로 넓힌 것이다. 목업은 pages/PassthroughPage.tsx 다.
import { useState } from "react";
import { Checklist, Code, DataTable, Dim, KV, L, Note, Num, Panel, Split, Status, Tag, Tiles, Toolbar, type StatusKind } from "@/components";
import { InventoryPage, pciKey, type Collected } from "./shared";

type Device = Collected["report"]["pciDevices"][number] & { node: string; model?: string };

/** 커널 드라이버와 IOMMU 그룹으로 Passthrough 에 쓸 수 있는지 판정한다. */
function verdict(d: Device): { kind: StatusKind; label: string } {
  if (!d.iommuGroup) return { kind: "bad", label: "IOMMU 꺼짐" };
  if (d.driver === "vfio-pci") return { kind: "ok", label: "Passthrough 준비됨" };
  if (!d.driver) return { kind: "warn", label: "미바인딩" };
  return { kind: "info", label: "Host 드라이버 사용 중" };
}

function Body({ items }: { items: Collected[] }) {
  const devices: Device[] = items.flatMap(({ node, report }) =>
    report.pciDevices.map((d) => ({ ...d, node: node.name, model: report.gpus.find((g) => pciKey(g.pciBusId) === pciKey(d.address))?.name })),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const key = (d: Device) => `${d.node}/${d.address}`;
  const selected = devices.find((d) => key(d) === picked) ?? devices.find((d) => d.driver === "vfio-pci") ?? devices[0];
  const count = (f: (d: Device) => boolean) => String(devices.filter(f).length);
  const tiles = (
    <Tiles
      items={[
        { label: "NVIDIA GPU (PCI)", value: String(devices.length) },
        { label: "vfio-pci (Passthrough)", value: count((d) => d.driver === "vfio-pci"), kind: "ok" },
        { label: "nvidia 드라이버", value: count((d) => d.driver === "nvidia") },
        { label: "미바인딩", value: count((d) => !d.driver), kind: devices.some((d) => !d.driver) ? "warn" : undefined },
        { label: "IOMMU 꺼짐", value: count((d) => !d.iommuGroup), kind: devices.some((d) => !d.iommuGroup) ? "bad" : undefined },
      ]}
    />
  );
  if (!selected)
    return (
      <>
        {tiles}
        <Panel title="PCI 장치가 수집되지 않았습니다">
          <Note>수집된 노드의 sysfs에서 NVIDIA GPU를 찾지 못했습니다.</Note>
        </Panel>
      </>
    );
  // resource_class 는 운영자가 정하는 이름이다. 장치 ID 로 자리만 채워 둔다.
  const rc = `CUSTOM_PGPU_${selected.productId.toUpperCase()}`;
  const v = verdict(selected);
  return (
    <>
      {tiles}
      <Split
        side={
          <Panel title={`${selected.node} · ${selected.address}`}>
            <Checklist
              items={[
                selected.iommuGroup
                  ? { state: "ok", text: "IOMMU 켜짐", sub: `IOMMU 그룹 ${selected.iommuGroup}` }
                  : { state: "bad", text: "IOMMU 꺼짐", sub: "BIOS의 VT-d/AMD-Vi와 커널 인자(intel_iommu=on 등)를 확인해 주세요." },
                selected.driver === "vfio-pci"
                  ? { state: "ok", text: "vfio-pci에 바인딩됨" }
                  : {
                      state: "warn",
                      text: selected.driver ? `${selected.driver} 드라이버에 바인딩됨` : "드라이버에 바인딩되지 않음",
                      sub: "Passthrough로 쓰려면 vfio-pci에 바인딩해야 합니다.",
                    },
              ]}
            />
            <KV
              labelWidth={96}
              items={[
                ["모델", selected.model ?? <Dim>Host 드라이버에 보이지 않음</Dim>],
                ["장치 ID", `${selected.vendorId}:${selected.productId}`],
                ["NUMA", selected.numaNode === undefined ? <Dim>-</Dim> : String(selected.numaNode)],
                ["판정", <Status kind={v.kind}>{v.label}</Status>],
              ]}
            />
            <Note>이 장치에 맞춘 Nova 설정(DeviceSpec 방식)입니다. resource_class 이름은 환경에 맞게 바꿔 주세요.</Note>
            <Code>
              {`# Control 노드 nova.conf
[pci]
alias = {"device_type":"type-PF","resource_class":"${rc}"}

# Compute 노드 (${selected.node}) nova.conf
[pci]
device_spec = [{"address":"${selected.address}","vendor_id":"${selected.vendorId}","product_id":"${selected.productId}","resource_class":"${rc}","managed":"yes"}]

# Flavor
"pci_passthrough:alias"="${rc}:1"`}
            </Code>
          </Panel>
        }
      >
        <Panel label="NVIDIA GPU (PCI)">
          <Toolbar placeholder="Host 또는 PCI 주소를 입력해 주세요." chips={["전체", "vfio-pci", "nvidia", "확인 필요만"]} />
          <DataTable
            minWidth={880}
            pageSize={20}
            selected={devices.indexOf(selected)}
            onSelect={(i) => setPicked(key(devices[i]))}
            columns={[
              { name: "Host", weight: 13 },
              { name: "PCI 주소", weight: 12 },
              { name: "장치 ID", weight: 10 },
              { name: "모델", weight: 28 },
              { name: "커널 드라이버", weight: 11 },
              { name: "IOMMU", weight: 7, align: "right" },
              { name: "판정", weight: 19 },
            ]}
            rows={devices.map((d) => [
              <L to={`/nodes/${encodeURIComponent(d.node)}`}>{d.node}</L>,
              d.address,
              <Num>{`${d.vendorId}:${d.productId}`}</Num>,
              d.model ?? <Dim>-</Dim>,
              d.driver ? <Tag kind={d.driver === "vfio-pci" ? "green" : "gray"}>{d.driver}</Tag> : <Dim>없음</Dim>,
              d.iommuGroup ? <Num>{d.iommuGroup}</Num> : <Dim>-</Dim>,
              <Status kind={verdict(d).kind}>{verdict(d).label}</Status>,
            ])}
          />
          <Note>Passthrough GPU가 어느 VM에 연결됐는지는 아직 수집하지 않습니다. VM에 넘어간 GPU는 Host에서 사용률과 온도를 볼 수 없습니다.</Note>
        </Panel>
      </Split>
    </>
  );
}

export default function PassthroughLivePage() {
  return <InventoryPage title="Passthrough">{(items) => <Body items={items} />}</InventoryPage>;
}
