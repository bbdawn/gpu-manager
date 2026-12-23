// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { useParams } from "react-router";
import { HostTabs, Button, Chip, DataTable, KV, Mono, Note, Num, NumaBox, Page, Panel, Row, Split, Status, Tiles, Tab, TabPanel } from "@/components";
import { trailTo } from "@/mocks/infra";

export default function HostTopologyPage() {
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
      <HostTabs current="topology" />
      <Tiles
        items={[
          { label: "Socket", value: "2" },
          { label: "Core / Thread", value: "96 / 192" },
          { label: "NUMA Node", value: "2" },
          { label: "메모리", value: "1 TiB" },
          { label: "PCIe Link 저하", value: "1", kind: "warn" },
          { label: "NVLink", value: "48 / 48", kind: "ok", sub: "활성 / 전체" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="CPU 정보">
              <KV
                items={[
                  ["모델", "Intel Xeon Platinum 8468"],
                  ["Socket", "2"],
                  ["Core", "96 (Socket당 48)"],
                  ["Thread", "192"],
                  ["Governor", "performance"],
                  ["Hyper-Threading", "사용"],
                ]}
              />
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="토폴로지">
            <Row>
              <NumaBox
                node={0}
                cpus="0-47, 96-143"
                memory="512 GiB"
                groups={[
                  {
                    title: "PCIe Root 0000:16 · Switch",
                    items: (
                      <>
                        <Chip kind="blue">GPU 0</Chip>
                        <Chip kind="blue">GPU 1</Chip>
                        <Chip>mlx5_0 · 200G</Chip>
                      </>
                    ),
                  },
                  {
                    title: "PCIe Root 0000:36 · Switch",
                    items: (
                      <>
                        <Chip kind="blue">GPU 2</Chip>
                        <Chip kind="blue">GPU 3</Chip>
                        <Chip>nvme0n1</Chip>
                        <Chip>nvme1n1</Chip>
                      </>
                    ),
                  },
                ]}
              />
              <NumaBox
                node={1}
                cpus="48-95, 144-191"
                memory="512 GiB"
                groups={[
                  {
                    title: "PCIe Root 0000:98 · Switch",
                    items: (
                      <>
                        <Chip kind="blue">GPU 4</Chip>
                        <Chip kind="warn">GPU 5 · Gen4 x8</Chip>
                        <Chip>mlx5_1 · 200G</Chip>
                      </>
                    ),
                  },
                  {
                    title: "PCIe Root 0000:b8 · Switch",
                    items: (
                      <>
                        <Chip kind="blue">GPU 6</Chip>
                        <Chip kind="blue">GPU 7</Chip>
                        <Chip>nvme2n1</Chip>
                        <Chip>nvme3n1</Chip>
                      </>
                    ),
                  },
                ]}
              />
            </Row>
          </Tab>
          <Tab label="PCIe Link 상태">
            <DataTable
              minWidth={760}
              columns={[
                { name: "장치", weight: 15 },
                { name: "PCI Bus ID", weight: 15 },
                { name: "NUMA", weight: 8, align: "right" },
                { name: "현재 Link", weight: 13 },
                { name: "최대 Link", weight: 13 },
                { name: "AER 오류", weight: 12, align: "right" },
                { name: "상태", weight: 24 },
              ]}
              rows={[
                [
                  "GPU 0",
                  <>
                    <Mono>0000:18:00.0</Mono>
                  </>,
                  "0",
                  "Gen5 x16",
                  "Gen5 x16",
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "GPU 4",
                  <>
                    <Mono>0000:99:00.0</Mono>
                  </>,
                  "1",
                  "Gen5 x16",
                  "Gen5 x16",
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "GPU 5",
                  <>
                    <Mono>0000:9a:00.0</Mono>
                  </>,
                  "1",
                  "Gen4 x8",
                  "Gen5 x16",
                  "14",
                  <>
                    <Status kind="warn">속도 · 폭 저하</Status>
                  </>,
                ],
                [
                  "mlx5_0",
                  <>
                    <Mono>0000:17:00.0</Mono>
                  </>,
                  "0",
                  "Gen5 x16",
                  "Gen5 x16",
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "nvme0n1",
                  <>
                    <Mono>0000:37:00.0</Mono>
                  </>,
                  "0",
                  "Gen4 x4",
                  "Gen4 x4",
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
              ]}
            />
            <Note kind="red">GPU 5는 최대 대역폭의 25%로 동작합니다. 재장착 또는 라이저 점검이 필요합니다.</Note>
          </Tab>
          <Tab label="NUMA Locality">
            <DataTable
              minWidth={800}
              columns={[
                { name: "GPU", weight: 10 },
                { name: "NUMA", weight: 8, align: "right" },
                { name: "인접 NIC", weight: 16 },
                { name: "인접 NVMe", weight: 18 },
                { name: "연결 VM", weight: 18 },
                { name: "VM CPU Pinning", weight: 14 },
                { name: "판정", weight: 16 },
              ]}
              rows={[
                [
                  "GPU 0",
                  "0",
                  "mlx5_0",
                  "nvme0n1, nvme1n1",
                  "train-vit-02",
                  <>
                    <Num>0-15</Num>
                  </>,
                  <>
                    <Status kind="ok">같은 NUMA</Status>
                  </>,
                ],
                [
                  "GPU 1",
                  "0",
                  "mlx5_0",
                  "nvme0n1, nvme1n1",
                  "train-vit-03",
                  <>
                    <Num>16-31</Num>
                  </>,
                  <>
                    <Status kind="ok">같은 NUMA</Status>
                  </>,
                ],
                [
                  "GPU 4",
                  "1",
                  "mlx5_1",
                  "nvme2n1, nvme3n1",
                  "infer-api-01",
                  <>
                    <Num>32-39</Num>
                  </>,
                  <>
                    <Status kind="warn">원격 NUMA</Status>
                  </>,
                ],
                [
                  "GPU 5",
                  "1",
                  "mlx5_1",
                  "nvme2n1, nvme3n1",
                  "batch-eval-02",
                  <>
                    <Num>48-63</Num>
                  </>,
                  <>
                    <Status kind="ok">같은 NUMA</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="NVLink 상태">
            <DataTable
              minWidth={300}
              columns={[
                { name: "GPU", weight: 22 },
                { name: "활성 Link", weight: 24, align: "right" },
                { name: "송신", weight: 27, align: "right" },
                { name: "수신", weight: 27, align: "right" },
              ]}
              rows={[
                ["GPU 0", "6 / 6", "41 GB/s", "39 GB/s"],
                ["GPU 1", "6 / 6", "38 GB/s", "40 GB/s"],
                ["GPU 2", "6 / 6", "12 GB/s", "11 GB/s"],
                ["GPU 3", "6 / 6", "0 GB/s", "0 GB/s"],
              ]}
            />
            <KV
              labelWidth={88}
              items={[
                ["NVSwitch", "4개 · 모든 GPU 완전 연결"],
                ["CRC 오류", "0"],
              ]}
            />
          </Tab>
          <Tab label="CPU Affinity">
            <DataTable
              minWidth={300}
              columns={[
                { name: "VM", weight: 40 },
                { name: "vCPU", weight: 14, align: "right" },
                { name: "Pinning", weight: 20 },
                { name: "NUMA", weight: 26 },
              ]}
              rows={[
                [
                  "train-vit-02",
                  "16",
                  <>
                    <Num>0-15</Num>
                  </>,
                  "0",
                ],
                [
                  "train-vit-03",
                  "16",
                  <>
                    <Num>16-31</Num>
                  </>,
                  "0",
                ],
                [
                  "infer-api-01",
                  "8",
                  <>
                    <Num>32-39</Num>
                  </>,
                  "0 (불일치)",
                ],
                [
                  <>
                    <Num>batch-eval-02</Num>
                  </>,
                  "16",
                  <>
                    <Num>48-63</Num>
                  </>,
                  "1",
                ],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
