// 실제 서버(gpu-server)에 연결된 정합성 화면. TUI 의 "mdev orphan 탐지"를 여러 노드로 넓힌 것이다. 목업은 pages/ReconcilePage.tsx 다.
import { useState } from "react";
import { Code, DataTable, Dim, KV, L, Note, Panel, Split, Status, Tiles, Toolbar } from "@/components";
import { InventoryPage, type Collected } from "./shared";

type Mdev = Collected["report"]["mdevs"][number] & { node: string };

function Body({ items }: { items: Collected[] }) {
  const mdevs: Mdev[] = items.flatMap(({ node, report }) => report.mdevs.map((m) => ({ ...m, node: node.name })));
  const [picked, setPicked] = useState<string | null>(null);
  const orphans = mdevs.filter((m) => !m.inUse);
  const selected = mdevs.find((m) => m.uuid === picked) ?? orphans[0] ?? mdevs[0];
  const tiles = (
    <Tiles
      items={[
        { label: "mdev 전체", value: String(mdevs.length) },
        { label: "VM이 사용 중", value: String(mdevs.length - orphans.length), kind: "ok" },
        { label: "미연결 (orphan)", value: String(orphans.length), kind: orphans.length ? "warn" : undefined },
        { label: "mdev가 있는 Host", value: String(new Set(mdevs.map((m) => m.node)).size) },
      ]}
    />
  );
  if (!selected)
    return (
      <>
        {tiles}
        <Panel title="mdev 장치가 없습니다">
          <Note>수집된 노드에 mdev(vGPU, MIG mdev) 장치가 없습니다. Passthrough나 DeviceSpec 방식만 쓰는 노드는 mdev가 생기지 않습니다.</Note>
        </Panel>
      </>
    );
  return (
    <>
      {tiles}
      <Split
        side={
          <Panel title="선택한 mdev">
            <KV
              labelWidth={80}
              items={[
                ["Host", <L to={`/nodes/${encodeURIComponent(selected.node)}`}>{selected.node}</L>],
                ["UUID", selected.uuid],
                ["PCI", selected.pci || <Dim>-</Dim>],
                ["VM", selected.vm ?? <Dim>없음</Dim>],
                ["상태", selected.inUse ? <Status kind="ok">VM이 사용 중</Status> : <Status kind="warn">미연결 (orphan)</Status>],
              ]}
            />
            {selected.inUse ? (
              <Note>VM이 쓰고 있는 mdev입니다. 정리 대상이 아닙니다.</Note>
            ) : (
              <>
                <Note kind="red">어느 VM에도 연결되지 않은 mdev입니다. GPU 자원을 잡고 있어 새 VM이 이 슬롯을 쓰지 못합니다.</Note>
                <Code>{`# ${selected.node} 에서 실행\nmdevctl stop -u ${selected.uuid}`}</Code>
                <Note>
                  정리는 아직 이 화면에서 할 수 없습니다. 노드에서 위 명령이나 gpu-manager(TUI)의 mdev 정리 메뉴를 써 주세요. 실행 전에 VM 생성·삭제가 진행 중이
                  아닌지 확인해 주세요.
                </Note>
              </>
            )}
          </Panel>
        }
      >
        <Panel label="mdev 장치">
          <Toolbar placeholder="Host, UUID 또는 VM 이름을 입력해 주세요." chips={["전체", "사용 중", "미연결"]} />
          <DataTable
            minWidth={820}
            selected={mdevs.indexOf(selected)}
            onSelect={(i) => setPicked(mdevs[i].uuid)}
            columns={[
              { name: "Host", weight: 15 },
              { name: "mdev UUID", weight: 35 },
              { name: "PCI", weight: 14 },
              { name: "VM (libvirt)", weight: 19 },
              { name: "상태", weight: 17 },
            ]}
            rows={mdevs.map((m) => [
              m.node,
              m.uuid,
              m.pci || <Dim>-</Dim>,
              m.vm ?? <Dim>없음</Dim>,
              m.inUse ? <Status kind="ok">사용 중</Status> : <Status kind="warn">미연결</Status>,
            ])}
          />
          <Note>
            사용 여부는 각 노드에서 libvirt 도메인과 QEMU 프로세스를 조회해 판정합니다. gpu-manager를 root 권한 없이 실행하면 사용 중인 mdev가 미연결로 보일 수
            있으니, 노드 등록의 실행 명령에 sudo -n 을 붙여 주세요. OpenStack 서버 이름과의 매핑은 아직 수집하지 않습니다.
          </Note>
        </Panel>
      </Split>
    </>
  );
}

export default function ReconcileLivePage() {
  return <InventoryPage title="정합성 · mdev">{(items) => <Body items={items} />}</InventoryPage>;
}
