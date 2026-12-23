// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
  Bar,
  Button,
  Checklist,
  DataTable,
  KV,
  L,
  Mono,
  Num,
  Page,
  Panel,
  Split,
  Status,
  Tag,
  Tab,
  TabPanel,
  Note,
  download,
  toast,
} from "@/components";
import { useState } from "react";
import { now } from "@/mocks/ops";

export default function DiagnosticsPage() {
  const [collected, setCollected] = useState<string | null>(null);
  return (
    <Page
      title="진단 리포트"
      actions={
        <>
          <Button
            icon="add"
            onClick={() => {
              setCollected(now());
              toast("증거 수집을 다시 실행했습니다. nvidia-bug-report는 GPU 응답이 없어 이번에도 수집하지 못했습니다.");
            }}
          >
            증거 수집 실행
          </Button>
        </>
      }
    >
      <Split
        side={
          <>
            <Panel title="리포트 요약">
              <KV
                labelWidth={96}
                items={[
                  ["대상", "gpu-node-03 / GPU 2"],
                  [
                    "UUID",
                    <>
                      <Mono>GPU-5a1c3e0f…e9d1</Mono>
                    </>,
                  ],
                  [
                    "장애 시각",
                    <>
                      <Num>2026-12-23 09:14:52</Num>
                    </>,
                  ],
                  ["영향", <L to="/workloads?w=train-llm-01">VM 4대 · vGPU 4개</L>],
                  ["Health Score", "42"],
                  ["작성", "자동 생성"],
                ]}
              />
              <Actions>
                <Button
                  icon="download"
                  onClick={() =>
                    download(
                      "DR-20261223-001.md",
                      "# DR-20261223-001\n\n- 대상: gpu-node-03 / GPU 2\n- 장애 시각: 2026-12-23 09:14:52\n- 추정 원인: Double Bit ECC (Xid 48)\n",
                    )
                  }
                >
                  Markdown
                </Button>
                <Button
                  icon="download"
                  onClick={() =>
                    download(
                      "DR-20261223-001.json",
                      JSON.stringify({ id: "DR-20261223-001", target: "gpu-node-03 / GPU 2", at: "2026-12-23 09:14:52", cause: "Xid 48" }, null, 2),
                    )
                  }
                >
                  JSON
                </Button>
              </Actions>
            </Panel>
            <Panel title="수집 증거">
              {collected && <Note>{`마지막 수집 ${collected}`}</Note>}
              <Checklist
                items={[
                  { state: "ok", text: "nvidia-smi -q", sub: "42 KB" },
                  { state: "ok", text: "Kernel Log (dmesg)", sub: "장애 전후 10분" },
                  { state: "ok", text: "GPU 프로세스 목록", sub: "4건" },
                  { state: "ok", text: "libvirt 도메인 XML", sub: "4건" },
                  { state: "ok", text: "DCGM 지표", sub: "장애 전 1시간" },
                  { state: "bad", text: "nvidia-bug-report", sub: "GPU 응답 없음으로 수집 실패" },
                ]}
              />
            </Panel>
            <Panel title="권장 조치">
              <Checklist
                items={[
                  { state: "warn", text: "VM 4대 다른 Host로 이전" },
                  { state: "warn", text: "GPU Reset 후 dcgmi diag -r 3 실행" },
                  { state: "warn", text: "재발 시 RMA 접수", sub: "시리얼 1320000000000" },
                ]}
              />
              <Actions>
                <Button variant="primary" to={`/maintenance?job=${encodeURIComponent("GPU Reset")}&target=${encodeURIComponent("gpu-node-03 / GPU 2")}`}>
                  유지보수 작업 생성
                </Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <Panel title="진단 리포트 목록">
          <DataTable
            minWidth={640}
            selected={0}
            columns={[
              { name: "리포트", weight: 30 },
              { name: "대상", weight: 24 },
              { name: "생성 일시", weight: 24 },
              { name: "상태", weight: 22 },
            ]}
            rows={[
              [
                <>DR-20261223-001</>,
                "gpu-node-03 / GPU 2",
                <>
                  <Num>2026-12-23 09:16:10</Num>
                </>,
                <>
                  <Status kind="bad">조치 필요</Status>
                </>,
              ],
              [
                <>DR-20261222-004</>,
                "gpu-node-21 / GPU 1",
                <>
                  <Num>2026-12-22 22:43:30</Num>
                </>,
                <>
                  <Status kind="ok">종결</Status>
                </>,
              ],
              [
                <>DR-20261220-002</>,
                "gpu-node-01 / GPU 5",
                <>
                  <Num>2026-12-20 15:02:11</Num>
                </>,
                <>
                  <Status kind="warn">관찰 중</Status>
                </>,
              ],
            ]}
          />
        </Panel>
        <TabPanel>
          <Tab label="타임라인">
            <DataTable
              minWidth={760}
              columns={[
                { name: "시각", weight: 12 },
                { name: "출처", weight: 14 },
                { name: "이벤트", weight: 74 },
              ]}
              rows={[
                [
                  <>
                    <Num>09:12:30</Num>
                  </>,
                  <>
                    <Tag>DCGM</Tag>
                  </>,
                  "온도 78℃, 사용률 87%, 전력 286 W",
                ],
                [
                  <>
                    <Num>09:14:49</Num>
                  </>,
                  <>
                    <Tag>Kernel</Tag>
                  </>,
                  <>
                    <Mono>NVRM: Xid (PCI:0000:41:00): 48, Double Bit ECC Error</Mono>
                  </>,
                ],
                [
                  <>
                    <Num>09:14:51</Num>
                  </>,
                  <>
                    <Tag>Kernel</Tag>
                  </>,
                  <>
                    <Mono>pcieport 0000:40:01.1: AER: Uncorrected (Fatal) error</Mono>
                  </>,
                ],
                [
                  <>
                    <Num>09:14:52</Num>
                  </>,
                  <>
                    <Tag>Kernel</Tag>
                  </>,
                  <>
                    <Mono>NVRM: Xid (PCI:0000:41:00): 79, GPU has fallen off the bus</Mono>
                  </>,
                ],
                [
                  <>
                    <Num>09:14:53</Num>
                  </>,
                  <>
                    <Tag>libvirt</Tag>
                  </>,
                  "instance-0000084c 외 3대 vGPU 장치 오류",
                ],
                [
                  <>
                    <Num>09:15:20</Num>
                  </>,
                  <>
                    <Tag>OpenStack</Tag>
                  </>,
                  "train-llm-01 상태 ERROR 전환",
                ],
                [
                  <>
                    <Num>09:16:10</Num>
                  </>,
                  <>
                    <Tag kind="blue">GPU Manager</Tag>
                  </>,
                  "증거 수집 완료, 리포트 생성",
                ],
              ]}
            />
          </Tab>
          <Tab label="원인 분석">
            <DataTable
              minWidth={700}
              columns={[
                { name: "추정 원인", weight: 34 },
                { name: "신뢰도", weight: 22 },
                { name: "근거", weight: 44 },
              ]}
              rows={[
                [
                  "GPU 메모리 하드웨어 결함",
                  <>
                    <Bar value={74} tone="bad" width={64} />
                  </>,
                  "비정정 ECC 직후 Xid 79, Remapped row 2",
                ],
                [
                  "PCIe 슬롯 · 라이저 불량",
                  <>
                    <Bar value={18} tone="warn" width={64} />
                  </>,
                  "AER Fatal 동시 발생",
                ],
                [
                  "전원 · 과열",
                  <>
                    <Bar value={8} width={64} />
                  </>,
                  "온도 78℃로 임계 이하, 전력 정상",
                ],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
