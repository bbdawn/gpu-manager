// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/live 처럼 API 훅을 거친다.
import { useState } from "react";
import { useSearchParams } from "react-router";
import {
  Actions,
  Bar,
  Button,
  Checklist,
  DataTable,
  Dim,
  Grid,
  KV,
  L,
  Note,
  Num,
  Page,
  Panel,
  Plan,
  RadioGroup,
  Spark,
  Split,
  Status,
  SubTitle,
  Tab,
  TabPanel,
  Toolbar,
  download,
  toast,
  useAction,
  type StatusKind,
} from "@/components";
import { now, requestJob } from "@/mocks/ops";

type Impact = "낮음" | "중간" | "높음";
type Kind = {
  name: string;
  /** 이력 표에 쓰는 짧은 이름 */
  short: string;
  minutes: number;
  impact: Impact;
  /** 실행하는 동안 다른 VM·워크로드가 받는 영향 */
  affects: string;
  /** 이 대상에 적용되는 기준값과 그 기준이 전제하는 하드웨어 */
  baseline: string;
  hardware: string;
};

const kinds: Kind[] = [
  {
    name: "GPU 연산 성능",
    short: "GPU 연산 성능",
    minutes: 5,
    impact: "중간",
    affects: "대상 GPU를 100% 사용해 전력과 온도가 오릅니다. 같은 Host의 다른 GPU가 온도 제한에 가까우면 함께 느려질 수 있습니다.",
    baseline: "1,030 TFLOPS",
    hardware: "A100-SXM4-80GB",
  },
  {
    name: "GPU Memory Bandwidth",
    short: "GPU Memory Bandwidth",
    minutes: 2,
    impact: "낮음",
    affects: "대상 GPU 안에서만 동작합니다. 다른 VM에는 영향이 거의 없습니다.",
    baseline: "1,490 GB/s",
    hardware: "A100-SXM4-80GB",
  },
  {
    name: "PCIe Bandwidth",
    short: "PCIe Bandwidth",
    minutes: 3,
    impact: "중간",
    affects: "Host와 GPU 사이 전송에 Host 메모리 대역과 CPU 코어 2개를 씁니다. 같은 NUMA 노드의 VM이 잠시 느려질 수 있습니다.",
    baseline: "25.0 GB/s",
    hardware: "A100-SXM4-80GB · PCIe Gen4 x16",
  },
  {
    name: "GPU Latency",
    short: "GPU Latency",
    minutes: 2,
    impact: "낮음",
    affects: "작은 전송을 반복합니다. 다른 VM에는 영향이 거의 없습니다.",
    baseline: "11 μs",
    hardware: "PCIe Gen4 x16",
  },
  {
    name: "Multi-GPU (NCCL)",
    short: "Multi-GPU (NCCL)",
    minutes: 6,
    impact: "중간",
    affects: "선택한 GPU 전부를 독점합니다. NVLink만 쓰므로 선택하지 않은 GPU의 통신에는 영향이 없습니다.",
    baseline: "235 GB/s",
    hardware: "NVLink 3.0 · 8 GPU",
  },
  {
    name: "Multi-Node (NCCL · RDMA)",
    short: "Multi-Node (NCCL)",
    minutes: 10,
    impact: "높음",
    affects: "두 Host 사이 RDMA 대역을 끝까지 씁니다. 같은 패브릭으로 분산 학습 중인 작업의 통신이 느려집니다.",
    baseline: "23.5 GB/s",
    hardware: "ConnectX-6 200G InfiniBand",
  },
  {
    name: "Network Bandwidth (iperf3)",
    short: "Network Bandwidth",
    minutes: 3,
    impact: "높음",
    affects: "데이터망 NIC의 대역을 끝까지 씁니다. 같은 NIC를 쓰는 VM의 네트워크가 느려집니다.",
    baseline: "100 Gb/s",
    hardware: "100GbE",
  },
  {
    name: "RDMA Bandwidth (perftest)",
    short: "RDMA Bandwidth",
    minutes: 3,
    impact: "높음",
    affects: "RDMA 포트의 대역을 끝까지 씁니다. 같은 포트로 통신하는 작업이 느려집니다.",
    baseline: "200 Gb/s",
    hardware: "ConnectX-6 200G InfiniBand",
  },
  {
    name: "NVMe IOPS · Throughput · Latency (fio)",
    short: "NVMe (fio)",
    minutes: 8,
    impact: "높음",
    affects: "대상 디스크에 읽기·쓰기 부하를 줍니다. 이 디스크를 쓰는 VM 3대의 I/O가 느려집니다. 쓰기는 새로 만든 시험 파일에만 합니다.",
    baseline: "800K IOPS",
    hardware: "PM9A3 3.84TB · PCIe Gen4 x4",
  },
];

const impactKind: Record<Impact, StatusKind> = { 낮음: "ok", 중간: "warn", 높음: "bad" };

type RunState = "완료" | "기준 미달" | "주의" | "실행 중" | "예약됨" | "승인 대기" | "실패" | "중단됨";
type Run = {
  id: number;
  kind: string;
  target: string;
  host: string;
  result?: string;
  /** 하드웨어 기준값 대비 % */
  pct?: number;
  /** 같은 대상의 직전 측정 대비 변화 */
  prev?: string;
  at: string;
  state: RunState;
  /** 진행 상황, 실패 사유 등 */
  detail?: string;
};

const stateKind: Record<RunState, StatusKind> = {
  완료: "ok",
  "기준 미달": "bad",
  주의: "warn",
  "실행 중": "info",
  예약됨: "info",
  "승인 대기": "warn",
  실패: "bad",
  중단됨: "off",
};

const seed: Run[] = [
  {
    id: 1,
    kind: "GPU 연산 성능",
    target: "gpu-node-01 / GPU 6",
    host: "gpu-node-01",
    result: "1,012 TFLOPS",
    pct: 98,
    prev: "-0.3%",
    at: "12-23 13:10",
    state: "완료",
  },
  {
    id: 2,
    kind: "GPU Memory Bandwidth",
    target: "gpu-node-01 / GPU 6",
    host: "gpu-node-01",
    result: "1,480 GB/s",
    pct: 99,
    prev: "+0.1%",
    at: "12-23 13:12",
    state: "완료",
  },
  {
    id: 3,
    kind: "PCIe Bandwidth",
    target: "gpu-node-01 / GPU 5",
    host: "gpu-node-01",
    result: "6.1 GB/s",
    pct: 24,
    prev: "-75%",
    at: "12-23 13:20",
    state: "기준 미달",
    detail: "Gen4 x16 기준의 24%입니다. 직전 측정(12-16, 24.6 GB/s)보다 75% 떨어졌습니다.",
  },
  {
    id: 4,
    kind: "Multi-GPU (NCCL)",
    target: "gpu-node-01 / GPU 6-7",
    host: "gpu-node-01",
    result: "228 GB/s",
    pct: 97,
    prev: "-0.9%",
    at: "12-23 13:31",
    state: "완료",
  },
  {
    id: 5,
    kind: "Multi-Node (NCCL)",
    target: "gpu-node-01 ↔ 02",
    host: "gpu-node-01",
    result: "21.4 GB/s",
    pct: 91,
    prev: "-1.8%",
    at: "12-23 13:48",
    state: "완료",
  },
  {
    id: 6,
    kind: "RDMA Bandwidth",
    target: "gpu-node-01 ↔ 02",
    host: "gpu-node-01",
    result: "196 Gb/s",
    pct: 98,
    prev: "0.0%",
    at: "12-23 14:02",
    state: "완료",
  },
  {
    id: 7,
    kind: "Network Bandwidth",
    target: "gpu-node-01 ↔ 02",
    host: "gpu-node-01",
    result: "94.1 Gb/s",
    pct: 94,
    prev: "-0.4%",
    at: "12-23 14:05",
    state: "완료",
  },
  {
    id: 8,
    kind: "NVMe (fio)",
    target: "gpu-node-01 / nvme2n1",
    host: "gpu-node-01",
    result: "612K IOPS",
    pct: 77,
    prev: "-11%",
    at: "12-23 14:20",
    state: "주의",
    detail: "기준의 77%입니다. 최근 4회 연속으로 낮아지고 있습니다 (Wear 82%).",
  },
  {
    id: 9,
    kind: "Multi-Node (NCCL)",
    target: "gpu-node-11 ↔ 12",
    host: "gpu-node-11",
    at: "12-23 14:31",
    state: "실패",
    detail: "3단계 중 2단계에서 gpu-node-12와의 SSH 연결이 끊겼습니다. 두 Host의 시험 프로세스는 정리했고, 부분 결과는 버렸습니다.",
  },
  {
    id: 10,
    kind: "GPU Latency",
    target: "gpu-node-03 / GPU 0",
    host: "gpu-node-03",
    at: "12-23 14:40",
    state: "실행 중",
    detail: "4단계 중 2단계 · 약 1분 남음",
  },
];

// 같은 대상의 과거 측정. 장치마다 처음 정상으로 측정한 값을 Baseline 으로 둔다.
const past = [
  { at: "12-23 13:20", result: "6.1 GB/s", pct: 24, prev: "-75%", note: "기준 미달" },
  { at: "12-16 02:00", result: "24.6 GB/s", pct: 98, prev: "-0.8%", note: "정기 측정" },
  { at: "12-09 02:00", result: "24.8 GB/s", pct: 99, prev: "+0.4%", note: "정기 측정" },
  { at: "12-02 02:00", result: "24.7 GB/s", pct: 99, prev: "-0.4%", note: "정기 측정" },
  { at: "11-25 02:00", result: "24.8 GB/s", pct: 99, prev: "0.0%", note: "정기 측정" },
  { at: "11-02 10:14", result: "24.8 GB/s", pct: 99, prev: "", note: "최초 측정 · 이 GPU의 Baseline" },
];

const bar = (pct?: number) => (pct === undefined ? "" : <Bar value={pct} tone={pct < 50 ? "bad" : pct < 80 ? "warn" : "default"} width={48} />);

export default function BenchmarkPage() {
  const [params] = useSearchParams();
  // 병목 분석의 [조치 후 재측정]은 ?kind= 로 종류를 정해서 넘어온다.
  const asked = Number(params.get("kind"));
  const [kind, setKind] = useState(Number.isInteger(asked) && asked >= 0 && asked < kinds.length && params.has("kind") ? asked : 2);
  const [runs, setRuns] = useState<Run[]>(seed);
  const [picked, setPicked] = useState(3);
  const [tab, setTab] = useState(0);
  const [dialog, ask] = useAction();
  const k = kinds[kind];
  const host = "gpu-node-01";
  const target = kind === 8 ? "gpu-node-01 / nvme2n1" : kind >= 5 ? "gpu-node-01 ↔ 02" : kind === 4 ? "gpu-node-01 / GPU 5-6" : "gpu-node-01 / GPU 5";
  const busy = runs.find((r) => r.host === host && r.state === "실행 중");
  const selected = runs.find((r) => r.id === picked) ?? runs[0];
  const patch = (id: number, p: Partial<Run>) => setRuns((list) => list.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const start = (later: boolean, from?: Run) => {
    const what = from ? (kinds.find((x) => x.short === from.kind) ?? k) : k;
    const where = from ? from.target : target;
    const whereHost = from ? from.host : host;
    const approval = what.impact === "높음";
    ask({
      title: later ? "벤치마크 예약" : "벤치마크 실행",
      submitLabel: later ? "예약" : approval ? "승인 요청" : "실행",
      body: (
        <>
          <Note kind={what.impact === "낮음" ? "gray" : "red"}>{`실행 중 영향 (${what.impact}): ${what.affects}`}</Note>
          <Plan
            items={[
              `${where}에서 ${what.name} 측정 (약 ${what.minutes}분)`,
              "실행 직전에 사전 조건을 다시 확인하고, 그사이 VM에 할당됐으면 시작하지 않음",
              "같은 Host에서 다른 벤치마크가 실행 중이면 시작하지 않음",
              "실패하거나 중단하면 시험 프로세스를 정리하고, 부분 결과는 기준 비교에 쓰지 않음",
              ...(approval ? ["영향이 큰 종류라 승인 후에 실행"] : []),
            ]}
          />
        </>
      ),
      fields: later ? [{ name: "at", label: "실행 시각", defaultValue: "02:00", hint: "24시간 형식. 다음에 오는 그 시각에 실행합니다." }] : undefined,
      onConfirm: (v) => {
        if (later && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.at)) return "시각을 02:00 형식으로 적어 주세요.";
        const running = runs.find((r) => r.host === whereHost && r.state === "실행 중");
        if (!later && !approval && running)
          return `${whereHost}에서 ${running.kind}(${running.target})가 실행 중입니다. 끝나거나 중단한 뒤 다시 실행해 주세요. 지금 예약해 둘 수도 있습니다.`;
        if (later && runs.some((r) => r.host === whereHost && r.state === "예약됨" && r.at === `${v.at} 예약`))
          return `${whereHost}에는 ${v.at}에 이미 예약된 벤치마크가 있습니다. 다른 시각을 골라 주세요.`;
        const state: RunState = later ? "예약됨" : approval ? "승인 대기" : "실행 중";
        const id = Math.max(...runs.map((r) => r.id)) + 1;
        const detail = later
          ? `${v.at}에 사전 조건을 확인한 뒤 실행합니다.`
          : approval
            ? "유지보수 작업에서 승인하면 실행됩니다."
            : `${what.minutes > 4 ? 4 : 3}단계 중 1단계 · 약 ${what.minutes}분 남음`;
        setRuns((list) => [{ id, kind: what.short, target: where, host: whereHost, at: later ? `${v.at} 예약` : now().slice(5, 16), state, detail }, ...list]);
        setPicked(id);
        requestJob(`벤치마크 · ${what.name}`, where, { approval: approval && !later, detail: what.affects });
        toast(
          later
            ? "벤치마크를 예약했습니다. 실행 이력에서 확인할 수 있습니다."
            : approval
              ? "영향이 큰 벤치마크라 승인을 요청했습니다. 유지보수 작업에서 승인하면 실행됩니다."
              : "벤치마크를 시작했습니다. 실행 이력에서 진행 상황을 볼 수 있습니다.",
        );
      },
    });
  };

  const stop = (r: Run) =>
    ask({
      title: r.state === "실행 중" ? "벤치마크 중단" : "예약 취소",
      submitLabel: r.state === "실행 중" ? "중단" : "예약 취소",
      body: (
        <Plan
          items={
            r.state === "실행 중"
              ? [`${r.target}의 ${r.kind} 시험 프로세스 종료`, "시험 파일과 임시 설정 정리", "부분 결과는 버리고 기준 비교에 쓰지 않음"]
              : [`${r.target}의 ${r.kind} ${r.at} 취소`]
          }
        />
      ),
      onConfirm: () => {
        patch(r.id, {
          state: "중단됨",
          detail:
            r.state === "실행 중"
              ? `운영자가 ${now().slice(11, 16)}에 중단했습니다. 시험 프로세스를 정리했고, 부분 결과는 버렸습니다.`
              : "운영자가 예약을 취소했습니다.",
        });
        toast(r.state === "실행 중" ? `${r.kind}를 중단했습니다.` : "예약을 취소했습니다.");
      },
    });

  return (
    <Page title="벤치마크" actions={<Button icon="refresh">새로 고침</Button>}>
      {dialog}
      <Split
        side={
          <Panel title="벤치마크 실행">
            <RadioGroup legend="종류" defaultIndex={kind} items={kinds.map((x) => x.name)} onChange={setKind} />
            <KV
              labelWidth={80}
              items={[
                ["대상", target],
                ["예상 소요", `약 ${k.minutes}분`],
                ["기준값", `${k.baseline} (${k.hardware})`],
                ["실행 중 영향", <Status kind={impactKind[k.impact]}>{k.impact}</Status>],
              ]}
            />
            <Note kind={k.impact === "낮음" ? "gray" : "red"}>{k.affects}</Note>
            <SubTitle>사전 조건</SubTitle>
            <Checklist
              items={[
                { state: "ok", text: "VM에 할당되지 않은 대상" },
                { state: "ok", text: "GPU 프로세스 없음" },
                { state: "ok", text: "Nova 스케줄링 제외됨", sub: "compute service disabled" },
                busy
                  ? { state: "bad", text: "같은 Host에서 벤치마크 실행 중", sub: `${busy.kind} · ${busy.target}. 끝나거나 중단해야 실행할 수 있습니다.` }
                  : { state: "ok", text: "같은 Host에서 실행 중인 벤치마크 없음" },
                { state: "warn", text: "같은 Host에 실행 중인 VM 12대", sub: "측정값에 영향을 주고, 측정이 VM에 영향을 줄 수 있습니다." },
              ]}
            />
            <Actions>
              <Button variant="primary" icon="play_arrow" onClick={() => start(false)}>
                {k.impact === "높음" ? "승인 요청" : "실행"}
              </Button>
              <Button onClick={() => start(true)}>예약</Button>
            </Actions>
          </Panel>
        }
      >
        <TabPanel index={tab} onIndex={setTab}>
          <Tab label="실행 이력">
            <Toolbar
              placeholder="Host 또는 종류를 입력해 주세요."
              chips={["전체", "GPU", "Network", "Storage", "확인 필요만"]}
              match={{
                GPU: (r) => /GPU|PCIe|NCCL/.test(r.text),
                Network: (r) => /Network|RDMA|iperf/.test(r.text),
                Storage: (r) => /NVMe|fio/.test(r.text),
                "확인 필요만": (r) => r.kinds.includes("bad") || r.kinds.includes("warn"),
              }}
            />
            <DataTable
              minWidth={900}
              selected={runs.indexOf(selected)}
              onSelect={(i) => setPicked(runs[i].id)}
              columns={[
                { name: "종류", weight: 20 },
                { name: "대상", weight: 20 },
                { name: "결과", weight: 13, align: "right" },
                { name: "기준 대비", weight: 12 },
                { name: "이전 대비", weight: 10, align: "right" },
                { name: "실행 일시", weight: 12 },
                { name: "상태", weight: 13 },
              ]}
              rows={runs.map((r) => [
                r.kind,
                r.target,
                r.result ?? "",
                bar(r.pct),
                r.prev ? <Num>{r.prev}</Num> : "",
                <Num>{r.at}</Num>,
                <Status kind={stateKind[r.state]}>{r.state}</Status>,
              ])}
            />
            <SubTitle>{`선택한 실행: ${selected.kind} · ${selected.target}`}</SubTitle>
            <Note kind={stateKind[selected.state] === "bad" ? "red" : stateKind[selected.state] === "info" ? "blue" : "gray"}>
              {selected.detail ?? `기준의 ${selected.pct}%이고, 같은 대상의 직전 측정과 비교해 ${selected.prev} 차이입니다.`}
            </Note>
            <Actions>
              {selected.state === "실행 중" && (
                <Button danger onClick={() => stop(selected)}>
                  중단
                </Button>
              )}
              {selected.state === "예약됨" && <Button onClick={() => stop(selected)}>예약 취소</Button>}
              {(selected.state === "실패" || selected.state === "중단됨") && <Button onClick={() => start(false, selected)}>다시 실행</Button>}
              {selected.state === "승인 대기" && <Button to="/maintenance">유지보수 작업에서 승인</Button>}
              {selected.id === 3 && <Button onClick={() => setTab(1)}>결과 상세</Button>}
              {selected.id === 3 && <Button onClick={() => setTab(2)}>과거 측정과 비교</Button>}
              {(selected.state === "기준 미달" || selected.state === "주의") && <Button to="/bottleneck">병목 분석에서 원인 보기</Button>}
            </Actions>
          </Tab>
          <Tab
            label="PCIe Bandwidth 결과"
            actions={
              <Button
                icon="download"
                onClick={() =>
                  download(
                    "pcie-bandwidth-gpu-node-01-gpu5.md",
                    "# PCIe Bandwidth\n\n- 대상: gpu-node-01 / GPU 5\n- 기준: A100-SXM4-80GB · PCIe Gen4 x16\n- 판정: Link 저하 (Gen4 x8), 직전 측정(12-16) 대비 -75%\n",
                  )
                }
              >
                리포트 내보내기
              </Button>
            }
          >
            <KV
              labelWidth={112}
              items={[
                ["대상", "gpu-node-01 / GPU 5 · 12-23 13:20"],
                ["기준 하드웨어", "A100-SXM4-80GB · PCIe Gen4 x16 · GPU와 같은 NUMA 노드의 메모리"],
                ["이 장치의 상태", <Status kind="bad">PCIe Gen4 x8 로 연결됨 (기준은 x16)</Status>],
              ]}
            />
            <DataTable
              minWidth={760}
              columns={[
                { name: "항목", weight: 26 },
                { name: "측정값", weight: 14, align: "right" },
                { name: "직전 (12-16)", weight: 15, align: "right" },
                { name: "기준값", weight: 14, align: "right" },
                { name: "기준 대비", weight: 31 },
              ]}
              rows={[
                ["Host → GPU (pinned)", "6.1 GB/s", "24.6 GB/s", "25.0 GB/s", <Bar value={24} tone="bad" />],
                ["GPU → Host (pinned)", "6.4 GB/s", "25.4 GB/s", "26.0 GB/s", <Bar value={25} tone="bad" />],
                ["Host → GPU (pageable)", "4.8 GB/s", "11.8 GB/s", "12.0 GB/s", <Bar value={40} tone="bad" />],
                ["GPU → GPU (같은 장치)", "1,410 GB/s", "1,415 GB/s", "1,450 GB/s", <Bar value={97} />],
                ["전송 지연 (64 KB)", "38 μs", "11 μs", "11 μs", <Bar value={29} tone="bad" />],
              ]}
            />
            <Note kind="red">
              PCIe Link가 Gen4 x8로 잡혀 Host-GPU 전송만 기준의 25% 수준입니다. GPU 내부 성능은 정상이고, 12-16 측정까지는 모든 항목이 기준의 98%
              이상이었습니다.
            </Note>
          </Tab>
          <Tab
            label="과거 측정 비교"
            actions={
              <Button
                onClick={() =>
                  ask({
                    title: "Baseline 다시 지정",
                    submitLabel: "지정",
                    body: (
                      <Note>
                        Baseline은 이 장치가 정상일 때의 값입니다. '이전 대비'와 병목 분석의 성능 저하 판정이 이 값을 씁니다. 하드웨어를 바꾼 뒤에만 다시 지정해
                        주세요.
                      </Note>
                    ),
                    fields: [
                      {
                        name: "run",
                        label: "Baseline으로 쓸 측정",
                        type: "select",
                        options: past.filter((p) => p.pct >= 90).map((p) => `${p.at} · ${p.result}`),
                      },
                    ],
                    onConfirm: (v) => toast(`gpu-node-01 / GPU 5의 PCIe Bandwidth Baseline을 ${v.run}(으)로 지정했습니다.`),
                  })
                }
              >
                Baseline 다시 지정
              </Button>
            }
          >
            <KV
              labelWidth={112}
              items={[
                ["대상", "gpu-node-01 / GPU 5 · PCIe Bandwidth (Host → GPU, pinned)"],
                ["장치 Baseline", "24.8 GB/s (11-02 최초 측정)"],
                ["현재", <Status kind="bad">Baseline의 25% · 12-16과 12-23 사이에 떨어짐</Status>],
              ]}
            />
            <Grid minWidth={300}>
              <Spark
                label="Host → GPU (pinned)"
                unit=" GB/s"
                tone="bad"
                axis={["11-02", "12-23"]}
                values={[24.8, 24.8, 24.7, 24.9, 24.8, 24.7, 24.8, 24.6, 6.1]}
              />
            </Grid>
            <DataTable
              minWidth={760}
              columns={[
                { name: "측정 일시", weight: 16 },
                { name: "결과", weight: 14, align: "right" },
                { name: "기준 대비", weight: 16 },
                { name: "이전 대비", weight: 12, align: "right" },
                { name: "비고", weight: 42 },
              ]}
              rows={past.map((p) => [
                <Num>{p.at}</Num>,
                p.result,
                bar(p.pct),
                p.prev ? <Num>{p.prev}</Num> : <Dim>-</Dim>,
                p.pct < 50 ? <Status kind="bad">{p.note}</Status> : p.note,
              ])}
            />
            <Note kind="blue">
              같은 기간의 작업 이력: 12-21에 gpu-node-01의 GPU 5를 재장착했습니다. 저하가 그 뒤에 시작됐으므로 라이저와 슬롯 접촉을 먼저 확인해 주세요.{" "}
              <L to="/hosts/gpu-node-01/topology">Host 토폴로지</L>
            </Note>
          </Tab>
          <Tab label="기준값">
            <Note>
              기준값은 하드웨어 구성마다 다릅니다. 같은 구성의 장치가 4대 이상이면 그 중앙값을, 아니면 사양값을 씁니다. 장치별 Baseline(처음 정상으로 측정한
              값)은 따로 보관해 '이전 대비'에 씁니다.
            </Note>
            <DataTable
              minWidth={860}
              columns={[
                { name: "종류", weight: 18 },
                { name: "하드웨어 조건", weight: 30 },
                { name: "기준값", weight: 14, align: "right" },
                { name: "출처", weight: 24 },
                { name: "적용 대상", weight: 14, align: "right" },
              ]}
              rows={[
                ["GPU 연산 성능", "A100-SXM4-80GB", "1,030 TFLOPS", "같은 모델 36장의 중앙값", "GPU 36"],
                ["GPU 연산 성능", "H100-SXM5-80GB", "2,950 TFLOPS", "같은 모델 16장의 중앙값", "GPU 16"],
                ["PCIe Bandwidth", "PCIe Gen4 x16", "25.0 GB/s", "사양 대역의 80%", "GPU 36"],
                ["PCIe Bandwidth", "PCIe Gen5 x16", "50.0 GB/s", "사양 대역의 80%", "GPU 16"],
                ["PCIe Bandwidth", "PCIe Gen4 x8 (라이저 분기 구성)", "12.5 GB/s", "사양 대역의 80%", "GPU 2"],
                ["Multi-GPU (NCCL)", "NVLink 3.0 · 8 GPU", "235 GB/s", "같은 구성 Host 5대의 중앙값", "Host 5"],
                ["Multi-Node (NCCL)", "ConnectX-6 200G InfiniBand · 같은 Leaf", "23.5 GB/s", "같은 구성 4쌍의 중앙값", "Host 8"],
                ["RDMA Bandwidth", "ConnectX-6 200G InfiniBand", "200 Gb/s", "NIC 사양", "포트 16"],
                ["Network Bandwidth", "100GbE", "100 Gb/s", "NIC 사양", "포트 16"],
                ["NVMe (fio)", "PM9A3 3.84TB · PCIe Gen4 x4", "800K IOPS", "제조사 사양 (4K 임의 읽기)", "디스크 24"],
                ["NVMe (fio)", "기준 없음", <Dim>-</Dim>, <Status kind="warn">구성이 1대뿐 · 장치 Baseline만 사용</Status>, "디스크 1"],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
