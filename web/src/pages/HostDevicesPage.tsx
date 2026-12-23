// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { useParams } from "react-router";
import { HostTabs, Bar, Button, Checklist, DataTable, KV, Mono, Note, Page, Panel, Split, Status, Tag, Tiles, Tab, TabPanel } from "@/components";
import { trailTo } from "@/mocks/infra";

export default function HostDevicesPage() {
  const { hostId = "gpu-node-01" } = useParams();
  return (
    <Page
      title={hostId}
      trail={trailTo({ host: hostId }).slice(0, 3).concat({ label: hostId })}
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <HostTabs current="devices" />
      <Tiles
        items={[
          { label: "NIC", value: "6", sub: "Link Up 6" },
          { label: "RDMA 장치", value: "2", kind: "ok" },
          { label: "NVMe", value: "4" },
          { label: "NVMe 주의", value: "1", kind: "warn", sub: "Wear 82%" },
          { label: "GPUDirect RDMA", value: "지원", kind: "ok" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="RoCE 설정">
              <KV
                labelWidth={96}
                items={[
                  ["인터페이스", "ens3f0, ens3f1"],
                  ["RoCE 버전", "v2"],
                  ["MTU", "9000"],
                  ["PFC", "Priority 3 사용"],
                  ["ECN", "사용"],
                  ["DSCP", "26"],
                  ["Trust 모드", "dscp"],
                ]}
              />
              <Note kind="red">ens3f0에서 Packet Drop 128건이 발생했습니다. PFC 설정을 스위치와 비교해 주세요.</Note>
            </Panel>
            <Panel title="GPUDirect RDMA">
              <Checklist
                items={[
                  { state: "ok", text: "nvidia-peermem 모듈 로드됨" },
                  { state: "ok", text: "MLNX_OFED 24.04 설치됨" },
                  { state: "ok", text: "GPU와 NIC가 같은 PCIe Switch", sub: "GPU 0-1 ↔ mlx5_0, GPU 4-5 ↔ mlx5_1" },
                  { state: "warn", text: "GPU 2-3, 6-7은 다른 Root Complex", sub: "경로가 CPU를 거쳐 성능이 낮습니다." },
                ]}
              />
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="NIC">
            <DataTable
              minWidth={860}
              columns={[
                { name: "이름", weight: 11 },
                { name: "모델", weight: 20 },
                { name: "속도", weight: 10, align: "right" },
                { name: "PCI Bus ID", weight: 14 },
                { name: "NUMA", weight: 7, align: "right" },
                { name: "유형", weight: 10 },
                { name: "Drop", weight: 9, align: "right" },
                { name: "Link", weight: 19 },
              ]}
              rows={[
                [
                  "mlx5_0",
                  "ConnectX-7 MT2910",
                  "200 Gb/s",
                  <>
                    <Mono>0000:17:00.0</Mono>
                  </>,
                  "0",
                  <>
                    <Tag kind="blue">InfiniBand</Tag>
                  </>,
                  "0",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
                [
                  "mlx5_1",
                  "ConnectX-7 MT2910",
                  "200 Gb/s",
                  <>
                    <Mono>0000:97:00.0</Mono>
                  </>,
                  "1",
                  <>
                    <Tag kind="blue">InfiniBand</Tag>
                  </>,
                  "0",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
                [
                  "ens3f0",
                  "ConnectX-6 Dx",
                  "100 Gb/s",
                  <>
                    <Mono>0000:4b:00.0</Mono>
                  </>,
                  "0",
                  <>
                    <Tag kind="blue">RoCE v2</Tag>
                  </>,
                  "128",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
                [
                  "ens3f1",
                  "ConnectX-6 Dx",
                  "100 Gb/s",
                  <>
                    <Mono>0000:4b:00.1</Mono>
                  </>,
                  "0",
                  <>
                    <Tag kind="blue">RoCE v2</Tag>
                  </>,
                  "0",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
                [
                  "eno1",
                  "Intel X710",
                  "10 Gb/s",
                  <>
                    <Mono>0000:01:00.0</Mono>
                  </>,
                  "0",
                  <>
                    <Tag>Ethernet</Tag>
                  </>,
                  "0",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
                [
                  "eno2",
                  "Intel X710",
                  "10 Gb/s",
                  <>
                    <Mono>0000:01:00.1</Mono>
                  </>,
                  "0",
                  <>
                    <Tag>Ethernet</Tag>
                  </>,
                  "0",
                  <>
                    <Status kind="ok">Up</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="RDMA · InfiniBand">
            <DataTable
              minWidth={780}
              columns={[
                { name: "장치", weight: 12 },
                { name: "Port", weight: 7, align: "right" },
                { name: "State", weight: 13 },
                { name: "Physical State", weight: 15 },
                { name: "Rate", weight: 12, align: "right" },
                { name: "LID", weight: 8, align: "right" },
                { name: "SM LID", weight: 9, align: "right" },
                { name: "인접 GPU", weight: 24 },
              ]}
              rows={[
                [
                  "mlx5_0",
                  "1",
                  <>
                    <Status kind="ok">Active</Status>
                  </>,
                  "LinkUp",
                  "200 Gb/s",
                  "14",
                  "1",
                  "GPU 0-3 (NUMA 0)",
                ],
                [
                  "mlx5_1",
                  "1",
                  <>
                    <Status kind="ok">Active</Status>
                  </>,
                  "LinkUp",
                  "200 Gb/s",
                  "15",
                  "1",
                  "GPU 4-7 (NUMA 1)",
                ],
              ]}
            />
          </Tab>
          <Tab label="NVMe">
            <DataTable
              minWidth={900}
              columns={[
                { name: "장치", weight: 10 },
                { name: "모델", weight: 18 },
                { name: "용량", weight: 10, align: "right" },
                { name: "펌웨어", weight: 11 },
                { name: "NUMA", weight: 7, align: "right" },
                { name: "온도", weight: 8, align: "right" },
                { name: "Wear", weight: 15 },
                { name: "Media 오류", weight: 10, align: "right" },
                { name: "상태", weight: 11 },
              ]}
              rows={[
                [
                  "nvme0n1",
                  "Samsung PM1733",
                  "3.84 TB",
                  "EPK9CB5Q",
                  "0",
                  "41℃",
                  <>
                    <Bar value={18} width={48} />
                  </>,
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "nvme1n1",
                  "Samsung PM1733",
                  "3.84 TB",
                  "EPK9CB5Q",
                  "0",
                  "43℃",
                  <>
                    <Bar value={21} width={48} />
                  </>,
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "nvme2n1",
                  "Samsung PM1733",
                  "3.84 TB",
                  "EPK9CB5Q",
                  "1",
                  "47℃",
                  <>
                    <Bar value={82} tone="warn" width={48} />
                  </>,
                  "0",
                  <>
                    <Status kind="warn">수명 주의</Status>
                  </>,
                ],
                [
                  "nvme3n1",
                  "Samsung PM1733",
                  "3.84 TB",
                  "EPK9CB5Q",
                  "1",
                  "42℃",
                  <>
                    <Bar value={19} width={48} />
                  </>,
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="NVMe 연결 구조">
            <DataTable
              minWidth={300}
              columns={[
                { name: "장치", weight: 30 },
                { name: "PCIe Root", weight: 36 },
                { name: "인접 GPU", weight: 34 },
              ]}
              rows={[
                [
                  "nvme0n1, nvme1n1",
                  <>
                    <Mono>0000:36</Mono>
                  </>,
                  "GPU 2, 3",
                ],
                [
                  "nvme2n1, nvme3n1",
                  <>
                    <Mono>0000:b8</Mono>
                  </>,
                  "GPU 6, 7",
                ],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
