// 실제 서버(gpu-server)에 연결된 MIG 화면. TUI 의 "MIG 프로파일 목록"과 인스턴스 조회를 여러 노드로 넓힌 것이다. 목업은 pages/MigPage.tsx 다.
import { useState } from "react";
import { DataTable, Dim, HostSelect, KV, Note, Num, Panel, SliceMap, Split, Status, SubTitle, Tag, Tiles, type SliceKind } from "@/components";
import { InventoryPage, type Collected } from "./shared";

const SLICES = 7;

/** "시작:크기" 위치로 슬라이스 배치도를 만든다. 드라이버가 위치를 주지 않으면(크기 0) null. */
function cellsOf(placements: string[]): [number, SliceKind][] | null {
  const spans = placements.map((p) => p.split(":").map(Number)).sort((a, b) => a[0] - b[0]);
  if (spans.length === 0 || spans.some(([start, size]) => !(size > 0) || !(start >= 0))) return null;
  const cells: [number, SliceKind][] = [];
  let at = 0;
  for (const [start, size] of spans) {
    if (start > at) cells.push([start - at, "free"]);
    cells.push([size, "used"]);
    at = start + size;
  }
  if (at < SLICES) cells.push([SLICES - at, "free"]);
  return cells;
}

function Body({ items }: { items: Collected[] }) {
  const hosts = items.filter((i) => i.report.gpus.some((g) => g.migCapable));
  const [hostName, setHostName] = useState<string | null>(null);
  const [gpuIndex, setGpuIndex] = useState<number | null>(null);
  const all = items.flatMap((i) => i.report.gpus);
  const tiles = (
    <Tiles
      items={[
        { label: "MIG 지원 GPU", value: String(all.filter((g) => g.migCapable).length) },
        { label: "MIG 켜짐", value: String(all.filter((g) => g.migEnabled).length) },
        {
          label: "재시작 후 변경",
          value: String(all.filter((g) => g.migEnabled !== g.migPending).length),
          kind: all.some((g) => g.migEnabled !== g.migPending) ? "warn" : undefined,
        },
        { label: "MIG Instance", value: String(items.reduce((n, i) => n + i.report.migInstances.length, 0)) },
      ]}
    />
  );
  if (hosts.length === 0)
    return (
      <>
        {tiles}
        <Panel title="MIG를 지원하는 GPU가 없습니다">
          <Note>수집된 노드의 GPU 중 MIG 모드를 지원하는 것이 없습니다. Passthrough(vfio-pci)로 묶인 GPU는 Host에서 MIG 상태를 볼 수 없습니다.</Note>
        </Panel>
      </>
    );

  const host = hosts.find((h) => h.node.name === hostName) ?? hosts[0];
  const gpus = host.report.gpus.filter((g) => g.migCapable);
  const gpu = gpus.find((g) => g.index === gpuIndex) ?? gpus.find((g) => g.migEnabled) ?? gpus[0];
  const instances = host.report.migInstances.filter((m) => m.gpu === gpu.index);
  const profiles = host.report.migProfiles.filter((p) => p.gpu === gpu.index);
  // CI 가 여러 개인 GI 는 인스턴스 목록에 여러 줄로 나오므로, 배치도는 GI 기준으로 한 번만 그린다.
  const cells = cellsOf([...new Map(instances.map((m) => [m.gi, m.placement])).values()]);
  const usedOf = (index: number) => {
    const p = host.report.migProfiles.find((x) => x.gpu === index && x.slices === 1);
    return p ? `${p.total - p.free} / ${p.total}` : "-";
  };

  return (
    <>
      {tiles}
      <Split
        side={
          <Panel title={`GPU ${gpu.index} 생성 가능한 Profile`}>
            {profiles.length === 0 ? (
              <Note>{gpu.migEnabled ? "드라이버가 Profile을 돌려주지 않았습니다." : "MIG 모드가 꺼져 있어 Profile이 없습니다."}</Note>
            ) : (
              <DataTable
                minWidth={340}
                columns={[
                  { name: "Profile", weight: 34 },
                  { name: "ID", weight: 12, align: "right" },
                  { name: "여유 / 전체", weight: 24, align: "right" },
                  { name: "메모리", weight: 30, align: "right" },
                ]}
                rows={profiles.map((p) => [
                  p.name.replace(/^MIG /, ""),
                  <Num>{p.id}</Num>,
                  p.free === 0 ? <Dim>{`0 / ${p.total}`}</Dim> : <Num>{`${p.free} / ${p.total}`}</Num>,
                  <Num>{`${p.memoryMB.toLocaleString()} MiB`}</Num>,
                ])}
              />
            )}
            <Note>Instance 생성과 삭제는 아직 이 화면에서 할 수 없습니다. 노드에서 gpu-manager(TUI)의 MIG 메뉴를 써 주세요.</Note>
          </Panel>
        }
      >
        <Panel
          title="GPU"
          actions={
            hosts.length > 1 ? (
              <HostSelect options={hosts.map((h) => h.node.name)} value={host.node.name} onChange={(v) => (setHostName(v), setGpuIndex(null))} />
            ) : undefined
          }
        >
          <KV
            labelWidth={96}
            items={[
              ["Host", host.node.name],
              ["Driver", host.report.driverVersion ?? <Dim>-</Dim>],
            ]}
          />
          <DataTable
            minWidth={640}
            selected={gpus.indexOf(gpu)}
            onSelect={(i) => setGpuIndex(gpus[i].index)}
            columns={[
              { name: "GPU", weight: 8, align: "right" },
              { name: "모델", weight: 36 },
              { name: "MIG 모드", weight: 22 },
              { name: "Instance", weight: 14, align: "right" },
              { name: "사용 슬라이스", weight: 20, align: "right" },
            ]}
            rows={gpus.map((g) => [
              <Num>{String(g.index)}</Num>,
              g.name,
              g.migEnabled !== g.migPending ? (
                <Status kind="warn">{g.migEnabled ? "켜짐 · 재시작 후 꺼짐" : "꺼짐 · 재시작 후 켜짐"}</Status>
              ) : g.migEnabled ? (
                <Tag kind="blue">켜짐</Tag>
              ) : (
                <Tag>꺼짐</Tag>
              ),
              <Num>{g.migEnabled ? String(host.report.migInstances.filter((m) => m.gpu === g.index).length) : "-"}</Num>,
              <Num>{g.migEnabled ? usedOf(g.index) : "-"}</Num>,
            ])}
          />
          <SubTitle>{`GPU ${gpu.index} MIG Instance`}</SubTitle>
          {cells && <SliceMap cells={cells} />}
          {instances.length === 0 ? (
            <Note>{gpu.migEnabled ? "MIG Instance가 없습니다." : "MIG 모드가 꺼져 있습니다."}</Note>
          ) : (
            <DataTable
              minWidth={560}
              columns={[
                { name: "GI", weight: 12, align: "right" },
                { name: "CI", weight: 12, align: "right" },
                { name: "Profile", weight: 40 },
                { name: "슬라이스 위치 (시작:크기)", weight: 36 },
              ]}
              rows={instances.map((m) => [
                <Num>{m.gi}</Num>,
                m.ci ? <Num>{m.ci}</Num> : <Dim>없음</Dim>,
                m.profile,
                cells ? <Num>{m.placement}</Num> : <Dim>드라이버가 주지 않음</Dim>,
              ])}
            />
          )}
        </Panel>
      </Split>
    </>
  );
}

export default function MigLivePage() {
  return <InventoryPage title="MIG">{(items) => <Body items={items} />}</InventoryPage>;
}
