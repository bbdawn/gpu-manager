// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Bar, Button, Checklist, DataTable, Dim, KV, L, Num, Page, Panel, Split, Status, Tiles, Toolbar, Tab, TabPanel, GpuFleetMap } from "@/components";

export default function HealthPage() {
  return (
    <Page
      title="Health"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <Tiles
        items={[
          { label: "정상", value: "51", kind: "ok" },
          { label: "주의", value: "2", kind: "warn" },
          { label: "장애", value: "1", kind: "bad" },
          { label: "Xid (24시간)", value: "3" },
          { label: "Uncorrectable ECC", value: "1", kind: "bad" },
          { label: "Reset 필요", value: "1", kind: "warn" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="Host 하드웨어 상태 · gpu-node-03">
              <Checklist
                items={[
                  { state: "ok", text: "CPU", sub: "MCE 0건, 온도 61℃" },
                  { state: "ok", text: "RAM", sub: "EDAC 정정 0, 비정정 0" },
                  { state: "bad", text: "PCIe", sub: "AER Uncorrectable 1건 · 0000:41:00.0" },
                  { state: "ok", text: "NIC", sub: "Link Up 4 / 4" },
                  { state: "ok", text: "NVMe", sub: "SMART 정상 2 / 2" },
                ]}
              />
            </Panel>
          </>
        }
      >
        <Panel title="GPU 온도 지도">
          <GpuFleetMap initial="temp" />
        </Panel>
        <TabPanel>
          <Tab label="GPU Health">
            <Toolbar placeholder="Host 또는 GPU를 입력해 주세요." chips={["전체", "주의 · 장애만"]} />
            <DataTable
              minWidth={900}
              columns={[
                { name: "Host / GPU", weight: 17 },
                { name: "Score", weight: 13 },
                { name: "최근 Xid", weight: 9, align: "right" },
                { name: "ECC 정정", weight: 9, align: "right" },
                { name: "ECC 비정정", weight: 10, align: "right" },
                { name: "Remapped", weight: 9, align: "right" },
                { name: "온도", weight: 7, align: "right" },
                { name: "전력", weight: 11 },
                { name: "상태", weight: 15 },
              ]}
              rows={[
                [
                  <>
                    <L to="/gpus/gpu-node-03-2">gpu-node-03 / GPU 2</L>
                  </>,
                  <>
                    <Bar value={42} tone="bad" label="42" width={40} />
                  </>,
                  "79",
                  "128",
                  "1",
                  "2",
                  "78℃",
                  "정상",
                  <>
                    <Status kind="bad">Reset 필요</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-02-3">gpu-node-02 / GPU 3</L>
                  </>,
                  <>
                    <Bar value={71} tone="warn" label="71" width={40} />
                  </>,
                  "",
                  "0",
                  "0",
                  "0",
                  "84℃",
                  "Power Cap",
                  <>
                    <Status kind="warn">과열 주의</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-01-5">gpu-node-01 / GPU 5</L>
                  </>,
                  <>
                    <Bar value={78} tone="warn" label="78" width={40} />
                  </>,
                  "",
                  "0",
                  "0",
                  "0",
                  "58℃",
                  "정상",
                  <>
                    <Status kind="warn">PCIe 저하</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-01-0">gpu-node-01 / GPU 0</L>
                  </>,
                  <>
                    <Bar value={98} tone="ok" label="98" width={40} />
                  </>,
                  "",
                  "0",
                  "0",
                  "0",
                  "64℃",
                  "정상",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-21-4">gpu-node-21 / GPU 4</L>
                  </>,
                  <>
                    <Bar value={96} tone="ok" label="96" width={40} />
                  </>,
                  "",
                  "4",
                  "0",
                  "0",
                  "47℃",
                  "정상",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="Xid Error 이력">
            <DataTable
              minWidth={860}
              columns={[
                { name: "발생 일시", weight: 19 },
                { name: "Host / GPU", weight: 19 },
                { name: "Xid", weight: 7, align: "right" },
                { name: "설명", weight: 27 },
                { name: "영향 VM", weight: 14 },
                { name: "진단", weight: 14 },
              ]}
              rows={[
                [
                  <>
                    <Num>2026-12-23 09:14:52</Num>
                  </>,
                  "gpu-node-03 / GPU 2",
                  "79",
                  "GPU has fallen off the bus",
                  "train-llm-01 외 3",
                  <>
                    <L to="/diagnostics">리포트</L>
                  </>,
                ],
                [
                  <>
                    <Num>2026-12-23 09:14:49</Num>
                  </>,
                  "gpu-node-03 / GPU 2",
                  "48",
                  "Double Bit ECC Error",
                  "train-llm-01",
                  <>
                    <L to="/diagnostics">리포트</L>
                  </>,
                ],
                [
                  <>
                    <Num>2026-12-22 22:41:03</Num>
                  </>,
                  "gpu-node-21 / GPU 1",
                  "31",
                  "GPU memory page fault",
                  "notebook-08",
                  <>
                    <Dim>애플리케이션 원인</Dim>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="온도 · 전력 이상">
            <DataTable
              minWidth={300}
              columns={[
                { name: "GPU", weight: 44 },
                { name: "항목", weight: 28 },
                { name: "값", weight: 28, align: "right" },
              ]}
              rows={[
                ["gpu-node-02 / GPU 3", "온도", "84℃ / 85℃"],
                ["gpu-node-02 / GPU 3", "전력 제한", "412 W (Cap)"],
                ["gpu-node-03 / GPU 2", "온도", "78℃ / 85℃"],
              ]}
            />
          </Tab>
          <Tab label="Health Score 기준">
            <KV
              labelWidth={120}
              items={[
                ["Xid 치명", "-40"],
                ["비정정 ECC", "-20"],
                ["Remapped row", "개당 -5"],
                ["PCIe 저하", "-20"],
                ["온도 임계 근접", "-10"],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
