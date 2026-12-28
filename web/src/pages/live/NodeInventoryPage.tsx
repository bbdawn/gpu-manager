// 노드 하나에서 실제로 수집한 값을 그대로 보여준다. 실제 장비에서 수집이 맞는지 확인하는 화면이다.
import { useParams } from "react-router";
import { useCollectNode, useNodeInventory, type Report } from "@/api/live";
import { Bar, Button, Checklist, DataTable, Dim, KV, Note, Num, Page, Panel, Split, Status, TabPanel, Tag, Tiles, toast, download } from "@/components";
import { methodLabel, needsCheck, SourceNote, stateView, when } from "./shared";

const gib = (bytes: number) => `${(bytes / 2 ** 30).toFixed(bytes >= 10 * 2 ** 30 ? 0 : 1)} GiB`;
const dash = <Dim>-</Dim>;

function migLabel(g: Report["gpus"][number]) {
  if (!g.migCapable) return <Dim>미지원</Dim>;
  const pending = g.migEnabled !== g.migPending ? " · 재시작 후 변경" : "";
  return g.migEnabled ? <Tag kind="blue">{`켜짐 · ${g.migDevices}개${pending}`}</Tag> : <Tag>{`꺼짐${pending}`}</Tag>;
}

function Tables({ report }: { report: Report }) {
  return (
    <TabPanel>
      <Panel label={`GPU (${report.gpus.length})`}>
        {report.gpus.length === 0 ? (
          <Note>NVIDIA 드라이버에 보이는 GPU 가 없습니다. vfio-pci 에 묶인 Passthrough GPU 는 PCI 장치 탭에 나옵니다.</Note>
        ) : (
          <DataTable
            minWidth={1040}
            columns={[
              { name: "GPU", weight: 6 },
              { name: "모델", weight: 26 },
              { name: "PCI", weight: 14 },
              { name: "장치 ID", weight: 10 },
              { name: "메모리", weight: 18 },
              { name: "사용률", weight: 7, align: "right" },
              { name: "온도", weight: 7, align: "right" },
              { name: "전력", weight: 7, align: "right" },
              { name: "MIG", weight: 13 },
            ]}
            rows={report.gpus.map((g) => [
              <Num>{String(g.index)}</Num>,
              g.name,
              g.pciBusId || dash,
              <Num>{`${g.vendorId}:${g.productId}`}</Num>,
              <Bar
                value={g.memTotalBytes ? Math.round((g.memUsedBytes / g.memTotalBytes) * 100) : 0}
                label={`${gib(g.memUsedBytes)} / ${gib(g.memTotalBytes)}`}
              />,
              g.utilizationPct === undefined ? dash : <Num>{`${g.utilizationPct}%`}</Num>,
              g.temperatureC === undefined ? dash : <Num>{`${g.temperatureC}°C`}</Num>,
              g.powerWatts === undefined ? dash : <Num>{`${Math.round(g.powerWatts)} W`}</Num>,
              migLabel(g),
            ])}
          />
        )}
      </Panel>
      <Panel label={`MIG Instance (${report.migInstances.length})`}>
        {report.migInstances.length === 0 ? (
          <Note>MIG Instance 가 없습니다.</Note>
        ) : (
          <DataTable
            minWidth={620}
            columns={[
              { name: "GPU", weight: 10 },
              { name: "GI", weight: 10 },
              { name: "CI", weight: 10 },
              { name: "Profile", weight: 30 },
              { name: "슬라이스 위치 (시작:크기)", weight: 26 },
            ]}
            rows={report.migInstances.map((m) => [
              <Num>{String(m.gpu)}</Num>,
              <Num>{m.gi}</Num>,
              m.ci ? <Num>{m.ci}</Num> : <Dim>없음</Dim>,
              m.profile,
              <Num>{m.placement}</Num>,
            ])}
          />
        )}
      </Panel>
      <Panel label={`MIG Profile (${report.migProfiles.length})`}>
        {report.migProfiles.length === 0 ? (
          <Note>MIG 모드가 켜진 GPU 가 없습니다.</Note>
        ) : (
          <DataTable
            minWidth={680}
            columns={[
              { name: "GPU", weight: 8 },
              { name: "Profile", weight: 26 },
              { name: "ID", weight: 8, align: "right" },
              { name: "여유 / 전체", weight: 16, align: "right" },
              { name: "메모리", weight: 16, align: "right" },
              { name: "슬라이스", weight: 12, align: "right" },
            ]}
            rows={report.migProfiles.map((p) => [
              <Num>{String(p.gpu)}</Num>,
              p.name,
              <Num>{p.id}</Num>,
              <Num>{`${p.free} / ${p.total}`}</Num>,
              <Num>{`${p.memoryMB.toLocaleString()} MiB`}</Num>,
              <Num>{String(p.slices)}</Num>,
            ])}
          />
        )}
      </Panel>
      <Panel label={`PCI 장치 (${report.pciDevices.length})`}>
        {report.pciDevices.length === 0 ? (
          <Note>sysfs 에서 NVIDIA GPU 를 찾지 못했습니다.</Note>
        ) : (
          <DataTable
            minWidth={680}
            columns={[
              { name: "PCI 주소", weight: 18 },
              { name: "Vendor:Product", weight: 16 },
              { name: "Class", weight: 10 },
              { name: "커널 드라이버", weight: 18 },
              { name: "IOMMU 그룹", weight: 14, align: "right" },
              { name: "NUMA", weight: 10, align: "right" },
            ]}
            rows={report.pciDevices.map((d) => [
              d.address,
              <Num>{`${d.vendorId}:${d.productId}`}</Num>,
              <Num>{d.class}</Num>,
              d.driver ? <Tag kind={d.driver === "vfio-pci" ? "blue" : "gray"}>{d.driver}</Tag> : <Status kind="warn">미바인딩</Status>,
              d.iommuGroup ? <Num>{d.iommuGroup}</Num> : <Status kind="warn">IOMMU 꺼짐</Status>,
              d.numaNode === undefined ? dash : <Num>{String(d.numaNode)}</Num>,
            ])}
          />
        )}
      </Panel>
      <Panel label={`mdev (${report.mdevs.length})`}>
        {report.mdevs.length === 0 ? (
          <Note>mdev(vGPU) 장치가 없습니다.</Note>
        ) : (
          <DataTable
            minWidth={680}
            columns={[
              { name: "UUID", weight: 36 },
              { name: "PCI", weight: 18 },
              { name: "VM", weight: 24 },
              { name: "상태", weight: 14 },
            ]}
            rows={report.mdevs.map((m) => [
              m.uuid,
              m.pci,
              m.vm ?? <Dim>없음</Dim>,
              m.inUse ? <Status kind="ok">사용 중</Status> : <Status kind="warn">미연결</Status>,
            ])}
          />
        )}
      </Panel>
    </TabPanel>
  );
}

export default function NodeInventoryPage() {
  const { name = "" } = useParams();
  const { data, isPending, error } = useNodeInventory(name);
  const collect = useCollectNode();
  const crumb = { to: "/nodes", label: "노드 접속" };

  if (isPending)
    return (
      <Page title={name} crumb={crumb}>
        <p>수집 데이터를 불러오는 중입니다.</p>
      </Page>
    );
  if (error)
    return (
      <Page title={name} crumb={crumb}>
        <Note kind="red">{error.message}</Note>
      </Page>
    );

  const { node, report } = data;
  const failed = needsCheck(node);
  return (
    <Page
      title={`${node.name} 수집 데이터`}
      crumb={crumb}
      actions={
        <>
          {report && (
            <Button icon="download" onClick={() => download(`${node.name}-inventory.json`, JSON.stringify(report, null, 2))}>
              JSON 내려받기
            </Button>
          )}
          <Button
            variant="primary"
            icon="refresh"
            onClick={() =>
              collect.mutate(node.name, {
                onSuccess: (n) => toast(needsCheck(n) ? `수집 실패: ${n.error}` : "다시 수집했습니다."),
                onError: (e) => toast(e.message),
              })
            }
          >
            {collect.isPending ? "수집하는 중…" : "지금 수집"}
          </Button>
        </>
      }
    >
      {failed && (
        <Note kind="red">
          {`마지막 수집이 실패했습니다 (${stateView[node.state].label}): ${node.error ?? ""} ${node.pathNote ?? ""}`}
          {report ? ` 아래는 ${when(node.lastSeen)}에 마지막으로 성공한 값입니다.` : ""}
        </Note>
      )}
      <SourceNote source={report?.source} />
      {report ? (
        <>
          <Tiles
            items={[
              { label: "GPU (NVML)", value: String(report.gpus.length) },
              { label: "MIG 켜짐", value: String(report.gpus.filter((g) => g.migEnabled).length) },
              { label: "MIG Instance", value: String(report.migInstances.length) },
              { label: "vfio-pci (Passthrough)", value: String(report.pciDevices.filter((d) => d.driver === "vfio-pci").length) },
              { label: "mdev", value: String(report.mdevs.length) },
              { label: "경고", value: String(report.warnings.length), kind: report.warnings.length ? "warn" : undefined },
            ]}
          />
          <Split
            side={
              <Panel title="Host">
                <KV
                  labelWidth={96}
                  items={[
                    ["Hostname", report.host.hostname || dash],
                    ["OS", report.host.os ?? dash],
                    ["Kernel", report.host.kernel ?? dash],
                    ["Arch", report.host.arch],
                    ["NVIDIA Driver", report.driverVersion ?? dash],
                    ["접속", node.method === "local" ? methodLabel(node) : `SSH · ${node.target}`],
                    ["수집 시각", `${when(report.collectedAt)} (노드 시계)`],
                    ["연결 상태", <Status kind={stateView[node.state].kind}>{stateView[node.state].label}</Status>],
                  ]}
                />
                {report.warnings.length > 0 && <Checklist items={report.warnings.map((w) => ({ state: "bad" as const, text: "읽지 못한 항목", sub: w }))} />}
              </Panel>
            }
          >
            <Tables report={report} />
          </Split>
        </>
      ) : (
        <Panel title="아직 수집에 성공한 적이 없습니다">
          <Checklist items={node.path.map((p) => ({ state: p.state, text: p.label, sub: p.detail }))} />
        </Panel>
      )}
    </Page>
  );
}
