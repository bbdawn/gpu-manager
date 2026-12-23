// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
  Bar,
  Button,
  Checklist,
  DataTable,
  KV,
  Note,
  Num,
  Page,
  Panel,
  RadioGroup,
  Split,
  Status,
  SubTitle,
  Toolbar,
  Tab,
  TabPanel,
  Plan,
  download,
  useAction,
} from "@/components";
import { useState } from "react";
import { now, requestJob } from "@/mocks/ops";

const kinds = [
  "GPU 연산 성능",
  "GPU Memory Bandwidth",
  "PCIe Bandwidth",
  "GPU Latency",
  "Multi-GPU (NCCL)",
  "Multi-Node (NCCL · RDMA)",
  "Network Bandwidth (iperf3)",
  "RDMA Bandwidth (perftest)",
  "NVMe IOPS · Throughput · Latency (fio)",
];

export default function BenchmarkPage() {
  const [kind, setKind] = useState(2);
  const [runs, setRuns] = useState<{ kind: string; target: string; at: string; state: string }[]>([]);
  const [dialog, ask] = useAction();
  const target = "gpu-node-01 / GPU 5";
  const run = (mode?: unknown) => {
    const later = mode === "예약";
    ask({
      title: later ? "벤치마크 예약" : "벤치마크 실행",
      submitLabel: later ? "예약" : "실행",
      body: <Plan items={[`${target}에서 ${kinds[kind]} 측정`, "실행 직전에 사전 조건을 다시 확인", "VM에 할당된 GPU면 거부"]} />,
      fields: later ? [{ name: "at", label: "실행 시각", defaultValue: "02:00", hint: "24시간 형식. 다음에 오는 그 시각에 실행합니다." }] : undefined,
      onConfirm: (v) => {
        if (later && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.at)) return "시각을 02:00 형식으로 적어 주세요.";
        setRuns((list) => [{ kind: kinds[kind], target, at: later ? `${v.at} 예약` : now().slice(5, 16), state: later ? "예약됨" : "실행 중" }, ...list]);
        requestJob(`벤치마크 · ${kinds[kind]}`, target);
      },
      done: later ? "벤치마크를 예약했습니다. 실행 이력에서 확인할 수 있습니다." : "벤치마크를 시작했습니다. 실행 이력에서 진행 상황을 볼 수 있습니다.",
    });
  };
  return (
    <Page
      title="벤치마크"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      <Split
        side={
          <>
            <Panel title="벤치마크 실행">
              <RadioGroup legend="종류" defaultIndex={2} items={kinds} onChange={setKind} />
              <KV
                labelWidth={80}
                items={[
                  ["Host", "gpu-node-01"],
                  ["대상", "GPU 5"],
                  ["예상 소요", "약 3분"],
                ]}
              />
              <SubTitle>사전 조건</SubTitle>
              <Checklist
                items={[
                  { state: "ok", text: "VM에 할당되지 않은 GPU" },
                  { state: "ok", text: "GPU 프로세스 없음" },
                  { state: "ok", text: "Nova 스케줄링 제외됨", sub: "compute service disabled" },
                  { state: "warn", text: "같은 Host에 실행 중인 VM 12대", sub: "측정값에 영향을 줄 수 있습니다." },
                ]}
              />
              <Actions>
                <Button variant="primary" icon="play_arrow" onClick={run}>
                  실행
                </Button>
                <Button onClick={() => run("예약")}>예약</Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="실행 이력">
            <Toolbar
              placeholder="Host 또는 종류를 입력해 주세요."
              chips={["전체", "GPU", "Network", "Storage"]}
              match={{ GPU: (r) => /GPU|PCIe|NCCL/.test(r.text), Network: (r) => /Network|RDMA|iperf/.test(r.text), Storage: (r) => /NVMe|fio/.test(r.text) }}
            />
            <DataTable
              minWidth={900}
              selected={2 + runs.length}
              columns={[
                { name: "종류", weight: 22 },
                { name: "대상", weight: 21 },
                { name: "결과", weight: 17, align: "right" },
                { name: "기준 대비", weight: 16 },
                { name: "실행 일시", weight: 14 },
                { name: "상태", weight: 10 },
              ]}
              rows={[
                ...runs.map((r) => [r.kind, r.target, "", "", <Num>{r.at}</Num>, <Status kind="info">{r.state}</Status>]),
                [
                  <>GPU 연산 성능</>,
                  "gpu-node-01 / GPU 6",
                  "1,012 TFLOPS",
                  <>
                    <Bar value={98} width={48} />
                  </>,
                  <>
                    <Num>12-23 13:10</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>GPU Memory Bandwidth</>,
                  "gpu-node-01 / GPU 6",
                  "1,480 GB/s",
                  <>
                    <Bar value={99} width={48} />
                  </>,
                  <>
                    <Num>12-23 13:12</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>PCIe Bandwidth</>,
                  "gpu-node-01 / GPU 5",
                  "6.1 GB/s",
                  <>
                    <Bar value={24} tone="bad" width={48} />
                  </>,
                  <>
                    <Num>12-23 13:20</Num>
                  </>,
                  <>
                    <Status kind="bad">기준 미달</Status>
                  </>,
                ],
                [
                  <>Multi-GPU (NCCL)</>,
                  "gpu-node-01 / GPU 6-7",
                  "228 GB/s",
                  <>
                    <Bar value={97} width={48} />
                  </>,
                  <>
                    <Num>12-23 13:31</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>Multi-Node (NCCL)</>,
                  "gpu-node-01 ↔ 02",
                  "21.4 GB/s",
                  <>
                    <Bar value={91} width={48} />
                  </>,
                  <>
                    <Num>12-23 13:48</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>RDMA Bandwidth</>,
                  "gpu-node-01 ↔ 02",
                  "196 Gb/s",
                  <>
                    <Bar value={98} width={48} />
                  </>,
                  <>
                    <Num>12-23 14:02</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>Network Bandwidth</>,
                  "gpu-node-01 ↔ 02",
                  "94.1 Gb/s",
                  <>
                    <Bar value={94} width={48} />
                  </>,
                  <>
                    <Num>12-23 14:05</Num>
                  </>,
                  <>
                    <Status kind="ok">완료</Status>
                  </>,
                ],
                [
                  <>NVMe (fio)</>,
                  "gpu-node-01 / nvme2n1",
                  "612K IOPS",
                  <>
                    <Bar value={77} tone="warn" width={48} />
                  </>,
                  <>
                    <Num>12-23 14:20</Num>
                  </>,
                  <>
                    <Status kind="warn">주의</Status>
                  </>,
                ],
                [
                  <>GPU Latency</>,
                  "gpu-node-03 / GPU 0",
                  "",
                  "",
                  "",
                  <>
                    <Status kind="info">실행 중</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab
            label="PCIe Bandwidth 결과"
            actions={
              <>
                <Button
                  icon="download"
                  onClick={() =>
                    download("pcie-bandwidth-gpu-node-01-gpu5.md", "# PCIe Bandwidth\n\n- 대상: gpu-node-01 / GPU 5\n- 판정: Link 저하 (Gen3 x8)\n")
                  }
                >
                  리포트 내보내기
                </Button>
              </>
            }
          >
            <DataTable
              minWidth={640}
              columns={[
                { name: "항목", weight: 30 },
                { name: "측정값", weight: 16, align: "right" },
                { name: "기준값", weight: 16, align: "right" },
                { name: "기준 대비", weight: 38 },
              ]}
              rows={[
                [
                  "Host → GPU (pinned)",
                  "6.1 GB/s",
                  "25.0 GB/s",
                  <>
                    <Bar value={24} tone="bad" />
                  </>,
                ],
                [
                  "GPU → Host (pinned)",
                  "6.4 GB/s",
                  "26.0 GB/s",
                  <>
                    <Bar value={25} tone="bad" />
                  </>,
                ],
                [
                  "Host → GPU (pageable)",
                  "4.8 GB/s",
                  "12.0 GB/s",
                  <>
                    <Bar value={40} tone="bad" />
                  </>,
                ],
                [
                  "GPU → GPU (같은 장치)",
                  "1,410 GB/s",
                  "1,450 GB/s",
                  <>
                    <Bar value={97} />
                  </>,
                ],
                [
                  "전송 지연 (64 KB)",
                  "38 μs",
                  "11 μs",
                  <>
                    <Bar value={29} tone="bad" />
                  </>,
                ],
              ]}
            />
            <Note kind="red">PCIe Link가 Gen4 x8로 잡혀 Host-GPU 전송만 기준의 25% 수준입니다. GPU 내부 성능은 정상입니다.</Note>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
