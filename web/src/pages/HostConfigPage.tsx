// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
  Button,
  Checklist,
  Code,
  DataTable,
  Dim,
  L,
  Page,
  Panel,
  Split,
  Status,
  Tiles,
  Toolbar,
  Tab,
  TabPanel,
  Plan,
  download,
  useAction,
  Note,
} from "@/components";
import { useState } from "react";
import { requestJob } from "@/mocks/ops";

const hostNames = ["gpu-node-01", "gpu-node-02", "gpu-node-03", "gpu-node-11", "gpu-node-12", "gpu-node-21", "gpu-node-22", "gpu-lab-01"];
const baseline: [string, string][] = [
  ["NVIDIA Driver", "550.90.07"],
  ["CUDA", "12.4"],
  ["DCGM", "3.3.6"],
  ["IOMMU", "intel_iommu=on iommu=pt"],
  ["vfio-pci 바인딩", "GPU 0-7"],
  ["nouveau 차단", "차단"],
];
// Host 별로 기준과 다른 항목: [실제 값, 판정].
const drifts: Record<string, Record<string, [string, string]>> = {
  "gpu-node-12": { "NVIDIA Driver": ["550.54.15", "버전 낮음"], "vfio-pci 바인딩": ["GPU 0-6", "GPU 7 미바인딩"] },
  "gpu-node-22": { "NVIDIA Driver": ["550.54.15", "버전 낮음"] },
};

export default function HostConfigPage() {
  const [host, setHost] = useState("gpu-node-12");
  const [tab, setTab] = useState(0);
  const [dialog, ask] = useAction();
  const drifted = Object.keys(drifts[host] ?? {});
  const align = () =>
    ask({
      title: `${host} 기준으로 맞추기`,
      submitLabel: "요청",
      body: (
        <Plan
          items={[
            ...drifted.map((item) => `${item}: ${drifts[host][item][0]} → ${baseline.find(([b]) => b === item)![1]}`),
            "Driver 변경은 재부팅이 필요합니다. 승인 후 유지보수 작업으로 실행합니다.",
          ]}
        />
      ),
      onConfirm: () => {
        requestJob("구성 기준 맞추기", host, { approval: true, detail: drifted.join(", ") });
      },
      done: `${host}의 기준 맞추기를 요청했습니다. 유지보수 작업에서 승인을 기다립니다.`,
    });
  return (
    <Page
      title="구성 · Drift"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      <Tiles
        items={[
          { label: "Host", value: "8" },
          { label: "기준 일치", value: "5", kind: "ok" },
          { label: "Drift", value: "2", kind: "warn" },
          { label: "확인 불가", value: "1", kind: "bad" },
          { label: "기준 구성", value: "3종" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="기준 구성 pt-default">
              <Code>{`driver: 550.90.07
cuda: "12.4"
dcgm: 3.3.6
kernel_args:
  - intel_iommu=on
  - iommu=pt
mode: passthrough
vfio_pci:
  gpus: all
blacklist:
  - nouveau`}</Code>
              <Actions>
                <Button>수정</Button>
                <Button>버전 이력</Button>
              </Actions>
            </Panel>
            <Panel title="GPU Host 초기 구성">
              <Checklist
                items={[
                  { state: "ok", text: "Driver 설치", sub: "550.90.07" },
                  { state: "ok", text: "CUDA 설치", sub: "12.4" },
                  { state: "ok", text: "DCGM Exporter 설치", sub: "3.3.6" },
                  { state: "ok", text: "IOMMU · vfio 설정" },
                  { state: "skip", text: "MIG 구성", sub: "Passthrough 기준이라 건너뜀" },
                  { state: "ok", text: "검증", sub: "nvidia-smi, dcgmi diag -r 1" },
                ]}
              />
              <Actions>
                <Button icon="add">새 Host 구성 시작</Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <TabPanel index={tab} onIndex={setTab}>
          <Tab
            label="Host Inventory"
            actions={
              <>
                <Button icon="download" onClick={() => download("host-inventory.csv", ["host", ...hostNames].join("\n"))}>
                  내보내기
                </Button>
              </>
            }
          >
            <Toolbar placeholder="Host를 입력해 주세요." chips={["전체", "Drift만"]} match={{ Drift만: (r) => r.kinds.includes("warn") }} />
            <DataTable
              minWidth={900}
              selected={hostNames.indexOf(host)}
              onSelect={(n) => {
                setHost(hostNames[n]);
                setTab(1);
              }}
              columns={[
                { name: "Host", weight: 13 },
                { name: "GPU", weight: 14 },
                { name: "CPU", weight: 14 },
                { name: "RAM", weight: 8, align: "right" },
                { name: "NIC", weight: 14 },
                { name: "Storage", weight: 12 },
                { name: "기준 구성", weight: 11 },
                { name: "Drift", weight: 14 },
              ]}
              rows={[
                [
                  <>
                    <L to="/hosts/gpu-node-01">gpu-node-01</L>
                  </>,
                  "H100 × 8",
                  "Xeon 8468 × 2",
                  "1 TiB",
                  "CX-7 × 2",
                  "NVMe × 4",
                  "h100-mig",
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-02">gpu-node-02</L>
                  </>,
                  "H100 × 8",
                  "Xeon 8468 × 2",
                  "1 TiB",
                  "CX-7 × 2",
                  "NVMe × 4",
                  "h100-mig",
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-03">gpu-node-03</L>
                  </>,
                  "A100 × 4",
                  "EPYC 7543 × 2",
                  "512 GiB",
                  "CX-6 × 2",
                  "NVMe × 2",
                  "a100-vgpu",
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-11">gpu-node-11</L>
                  </>,
                  "H200 × 8",
                  "Xeon 8570 × 2",
                  "2 TiB",
                  "CX-7 × 4",
                  "NVMe × 8",
                  "pt-default",
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-12">gpu-node-12</L>
                  </>,
                  "H200 × 8",
                  "Xeon 8570 × 2",
                  "2 TiB",
                  "CX-7 × 4",
                  "NVMe × 8",
                  "pt-default",
                  <>
                    <Status kind="warn">2건</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-21">gpu-node-21</L>
                  </>,
                  "A100 × 8",
                  "EPYC 7543 × 2",
                  "1 TiB",
                  "CX-6 × 2",
                  "NVMe × 4",
                  "h100-mig",
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-node-22">gpu-node-22</L>
                  </>,
                  "A100 × 8",
                  "EPYC 7543 × 2",
                  "1 TiB",
                  "CX-6 × 2",
                  "NVMe × 4",
                  "h100-mig",
                  <>
                    <Status kind="warn">1건</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/hosts/gpu-lab-01">gpu-lab-01</L>
                  </>,
                  "A30 × 2",
                  "Xeon 6338",
                  "256 GiB",
                  "X710 × 2",
                  "NVMe × 1",
                  <>
                    <Dim>미지정</Dim>
                  </>,
                  <>
                    <Status kind="bad">연결 끊김</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab
            label={`${host} Drift`}
            actions={
              drifted ? (
                <Button variant="primary" onClick={align}>
                  기준으로 맞추기 요청
                </Button>
              ) : undefined
            }
          >
            {host === "gpu-lab-01" ? (
              <Note kind="red">연결이 끊겨 현재 구성을 읽을 수 없습니다. 노드 접속 화면에서 연결을 먼저 확인해 주세요.</Note>
            ) : (
              <DataTable
                minWidth={700}
                columns={[
                  { name: "항목", weight: 24 },
                  { name: "기준", weight: 24 },
                  { name: "실제", weight: 24 },
                  { name: "판정", weight: 28 },
                ]}
                rows={baseline.map(([item, want]) => {
                  const d = drifts[host]?.[item];
                  return [item, want, d ? d[0] : want, d ? <Status kind="warn">{d[1]}</Status> : <Status kind="ok">일치</Status>];
                })}
              />
            )}
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
