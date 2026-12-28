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
  Spark,
  Split,
  Status,
  Steps,
  SubTitle,
  Tab,
  TabPanel,
  Tag,
  Tiles,
  download,
  toast,
  useAction,
} from "@/components";
import { now, requestJob } from "@/mocks/ops";
import { allWorkloads } from "@/mocks/workloads";

const periods = ["최근 1시간", "최근 24시간", "최근 7일"];

// 원인마다 "확인됨"(직접 측정이나 벤치마크로 뒷받침됨)과 "추정"(간접 지표에서 미룬 것)을 나눈다.
const causes = [
  {
    name: "Storage 읽기 지연",
    share: 62,
    tone: "bad" as const,
    confirmed: true,
    confidence: "높음",
    evidence: "nvme2n1 p99 41 ms, 큐 깊이 128 포화",
    basis: "디스크 지연을 직접 측정했고, 12-23 NVMe 벤치마크도 기준의 77%입니다.",
  },
  {
    name: "DataLoader CPU 부족",
    share: 24,
    tone: "warn" as const,
    confirmed: false,
    confidence: "중간",
    evidence: "vCPU 16 중 iowait 34%, Load 22.4",
    basis: "VM 안의 지표가 없어 Host의 CPU 지표에서 미뤘습니다. iowait는 Storage 지연의 결과일 수도 있습니다.",
  },
  {
    name: "Remote NUMA 접근",
    share: 9,
    tone: "default" as const,
    confirmed: true,
    confidence: "높음",
    evidence: "numa_miss 4.1%",
    basis: "NUMA 통계를 직접 측정했습니다. 기준(10%) 안이라 영향이 작습니다.",
  },
  {
    name: "Network",
    share: 5,
    tone: "default" as const,
    confirmed: false,
    confidence: "낮음",
    evidence: "Drop 0, 대역 12% 사용",
    basis: "RDMA 카운터가 기간의 22% 동안 수집되지 않았습니다.",
  },
];

// 최근 24시간 중 GPU 가 일을 기다린 구간.
const episodes = [
  { from: "13:20", to: "진행 중", minutes: 45, area: "Storage", gpu: 39, event: "nvme2n1 p99 5 ms 초과, iowait 30% 이상", now: true },
  { from: "09:40", to: "10:05", minutes: 25, area: "Storage", gpu: 44, event: "같은 디스크에서 다른 VM의 체크포인트 저장" },
  { from: "03:00", to: "03:12", minutes: 12, area: "Network", gpu: 71, event: "Leaf 스위치 포트 플랩 1회 (RDMA 재전송 증가)" },
];

const correlations = [
  { a: "GPU 사용률", b: "Storage Read p99", r: -0.91, lag: "Storage 5~10초 앞섬", read: "읽기 지연이 오른 직후 GPU 사용률이 떨어짐" },
  { a: "Storage Read p99", b: "CPU iowait", r: 0.93, lag: "거의 동시", read: "함께 움직임 · 독립된 원인이 아닐 수 있음" },
  { a: "GPU 사용률", b: "CPU iowait", r: -0.88, lag: "iowait 0~5초 앞섬", read: "위 두 관계에서 따라 나오는 값" },
  { a: "GPU 사용률", b: "CPU user", r: -0.34, lag: "없음", read: "약함 · CPU 연산 부족으로 보기 어려움" },
  { a: "GPU 사용률", b: "NUMA miss", r: -0.21, lag: "없음", read: "약함" },
  { a: "GPU 사용률", b: "Network Drop", r: 0.03, lag: "없음", read: "관계 없음 (수집 누락 구간 제외)" },
];

type ActionState = "미적용" | "적용 요청됨";

export default function BottleneckPage() {
  const list = allWorkloads();
  const [params] = useSearchParams();
  const [name, setName] = useState(params.get("w") ?? "train-llm-01");
  const [period, setPeriod] = useState(periods[1]);
  const [applied, setApplied] = useState<Record<string, ActionState>>({});
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [dialog, ask] = useAction();
  const target = list.find((w) => w.name === name) ?? list[0];
  // 지표 예시는 train-llm-01 한 대의 것만 준비돼 있다. 다른 대상은 실제 연결 전까지 같은 수치가 보인다.
  const change = () =>
    ask({
      title: "분석 대상 변경",
      submitLabel: "변경",
      fields: [
        { name: "vm", label: "Workload", type: "select", options: list.map((w) => w.name), defaultValue: target.name },
        { name: "period", label: "기간", type: "select", options: periods, defaultValue: period },
      ],
      onConfirm: (v) => {
        setName(v.vm);
        setPeriod(v.period);
      },
      done: "분석 대상을 바꿨습니다.",
    });
  const apply = (action: string) =>
    ask({
      title: "권장 조치 요청",
      submitLabel: "요청",
      body: (
        <Note>
          {`"${action}"을(를) 유지보수 작업으로 요청합니다. 요청할 때 지금의 지표를 '조치 전' 값으로 저장해 두고, 조치가 끝나면 같은 지표와 벤치마크로 다시 재서 비교합니다.`}
        </Note>
      ),
      onConfirm: () => {
        setApplied((m) => ({ ...m, [action]: "적용 요청됨" }));
        setSnapshot((s) => s ?? now().slice(5, 16));
        requestJob(`병목 조치 · ${action}`, target.name, { approval: true, detail: "병목 분석의 권장 조치" });
        toast("조치를 요청했고, 조치 전 지표를 저장했습니다. 조치 전후 탭에서 비교할 수 있습니다.");
      },
    });
  const actionRow = (text: string, sub: string) => ({
    state: applied[text] ? ("ok" as const) : ("warn" as const),
    text: (
      <>
        {text} {applied[text] ? <Tag kind="blue">요청됨</Tag> : <Button onClick={() => apply(text)}>요청</Button>}
      </>
    ),
    sub,
  });

  return (
    <Page title="병목 분석" actions={<Button icon="refresh">새로 고침</Button>}>
      {dialog}
      {target.name !== "train-llm-01" && <Note>{`${target.name}의 지표는 아직 수집 전입니다. 아래 수치는 예시(train-llm-01)입니다.`}</Note>}
      <Tiles
        items={[
          { label: "GPU", value: "여유", kind: "ok", sub: "사용률 39%" },
          { label: "CPU", value: "주의", kind: "warn", sub: "iowait 34%" },
          { label: "NUMA", value: "정상", kind: "ok" },
          { label: "PCIe", value: "정상", kind: "ok" },
          { label: "Network", value: "정상", kind: "ok", sub: "일부 미수집" },
          { label: "Storage", value: "병목", kind: "bad", sub: "p99 41 ms" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="분석 대상">
              <KV
                labelWidth={96}
                items={[
                  ["VM", <L to={`/workloads?w=${encodeURIComponent(target.name)}`}>{target.name}</L>],
                  ["Host", <L to={`/hosts/${target.host}/topology`}>{target.host}</L>],
                  ["GPU", `${target.gpu} · ${target.resource}`],
                  ["기간", period],
                  ["Baseline", <L to="/benchmark">12-16 벤치마크</L>],
                  ["현재 성능", <Status kind="bad">Baseline의 43% · 13:20부터</Status>],
                ]}
              />
              <Actions>
                <Button onClick={change}>대상 변경</Button>
                <Button to={`/hosts/${target.host}/topology`}>Host 토폴로지</Button>
              </Actions>
            </Panel>
            <Panel title="진단 신뢰도">
              <KV
                labelWidth={96}
                items={[
                  ["종합", <Status kind="warn">중간 · 1순위 원인은 확인됨</Status>],
                  ["수집률", "6개 영역 중 4개 완전, 1개 일부, 1개 없음"],
                ]}
              />
              <SubTitle>데이터 수집 상태</SubTitle>
              <Checklist
                items={[
                  { state: "ok", text: "GPU (DCGM)", sub: "기간의 100% · 15초 간격" },
                  { state: "ok", text: "CPU · NUMA (Node Exporter)", sub: "기간의 100% · 15초 간격" },
                  { state: "ok", text: "Storage (디스크 지연, SMART)", sub: "기간의 100% · 15초 간격" },
                  { state: "ok", text: "PCIe (Link 상태, 전송량)", sub: "기간의 100% · 60초 간격" },
                  { state: "warn", text: "Network (RDMA 카운터)", sub: "기간의 78% · 03:10~08:25 누락. Network 판정은 참고용입니다." },
                  { state: "bad", text: "VM 내부 (DataLoader, 프로세스)", sub: "수집 안 함. VM 안의 원인은 Host 지표에서 미룬 추정입니다." },
                ]}
              />
            </Panel>
            <Panel title="권장 조치">
              <Checklist
                items={[
                  actionRow("데이터셋을 nvme0n1로 이동", "nvme2n1은 Wear 82%로 성능이 저하됐습니다. 확인된 1순위 원인에 대한 조치입니다."),
                  actionRow("DataLoader worker 수 조정", "현재 32, vCPU 16. 추정 원인에 대한 조치라 1번 조치 뒤에 효과를 다시 봅니다."),
                  { state: "skip", text: "GPU 증설은 효과 없음", sub: "GPU가 데이터를 기다리는 상태입니다." },
                ]}
              />
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab
            label="종합 분석"
            actions={
              <Button
                icon="description"
                onClick={() =>
                  download(
                    `bottleneck-${target.name}.md`,
                    `# 병목 분석: ${target.name}\n\n- Host: ${target.host}\n- GPU: ${target.gpu} (${target.resource})\n- 기간: ${period}\n- 판정: Storage 병목 (p99 41 ms, 확인됨)\n- 진단 신뢰도: 중간 (Network 일부 미수집, VM 내부 지표 없음)\n\n${causes
                      .map((c, i) => `${i + 1}. ${c.name} · ${c.confirmed ? "확인됨" : "추정"} · 기여도 ${c.share}% · ${c.evidence}`)
                      .join("\n")}\n`,
                  )
                }
              >
                리포트 생성
              </Button>
            }
          >
            <DataTable
              minWidth={860}
              columns={[
                { name: "순위", weight: 6, align: "right" },
                { name: "추정 원인", weight: 22 },
                { name: "구분", weight: 10 },
                { name: "기여도", weight: 17 },
                { name: "신뢰도", weight: 9 },
                { name: "근거", weight: 36 },
              ]}
              rows={causes.map((c, i) => [
                String(i + 1),
                c.name,
                c.confirmed ? <Tag kind="green">확인됨</Tag> : <Tag>추정</Tag>,
                <Bar value={c.share} tone={c.tone} width={64} />,
                c.confidence,
                c.evidence,
              ])}
            />
            <Note kind="blue">GPU 사용률이 13:20부터 90%에서 39%로 떨어졌고, 같은 시각 iowait가 3%에서 34%로 올랐습니다.</Note>
            <SubTitle>확인됨과 추정을 나눈 근거</SubTitle>
            <Checklist
              items={causes.map((c) => ({
                state: c.confirmed ? ("ok" as const) : ("warn" as const),
                text: `${c.name} · ${c.confirmed ? "확인됨" : "추정"}`,
                sub: c.basis,
              }))}
            />
            <Note>
              기여도는 GPU가 일을 기다린 시간을 각 지표의 초과 구간에 나눠 붙인 값입니다. 추정 원인의 기여도는 확인된 원인을 조치한 뒤 달라질 수 있습니다.
            </Note>
          </Tab>
          <Tab label="시간대별">
            <KV
              labelWidth={112}
              items={[
                ["병목 시간", `${period} 중 1시간 22분 (5.7%) · 3회`],
                ["지금", <Status kind="bad">13:20부터 45분째 진행 중 (Storage)</Status>],
              ]}
            />
            <Grid minWidth={300}>
              <Spark
                label="GPU 사용률"
                unit="%"
                values={[91, 88, 90, 86, 62, 41, 38, 44, 40, 36, 39, 42, 37, 41, 35, 38, 40, 36, 39, 37, 41, 38, 36, 39]}
                axis={["12:40", "14:05"]}
              />
              <Spark
                label="Storage Read p99"
                unit=" ms"
                tone="bad"
                values={[2, 2, 3, 2, 14, 33, 39, 36, 40, 43, 41, 38, 42, 40, 44, 41, 39, 42, 41, 43, 40, 41, 42, 41]}
                axis={["12:40", "14:05"]}
              />
              <Spark
                label="CPU iowait"
                unit="%"
                tone="warn"
                values={[2, 3, 2, 4, 18, 31, 35, 30, 33, 37, 34, 31, 36, 33, 38, 35, 33, 36, 34, 36, 32, 35, 37, 34]}
                axis={["12:40", "14:05"]}
              />
            </Grid>
            <DataTable
              minWidth={820}
              columns={[
                { name: "시작", weight: 9 },
                { name: "종료", weight: 11 },
                { name: "지속", weight: 9, align: "right" },
                { name: "병목 영역", weight: 13 },
                { name: "GPU 사용률", weight: 15 },
                { name: "같은 시각에 일어난 일", weight: 43 },
              ]}
              rows={episodes.map((e) => [
                <Num>{e.from}</Num>,
                e.now ? <Status kind="bad">{e.to}</Status> : <Num>{e.to}</Num>,
                <Num>{`${e.minutes}분`}</Num>,
                e.area,
                <Bar value={e.gpu} tone={e.gpu < 50 ? "bad" : "warn"} width={48} />,
                e.event,
              ])}
            />
            <Note>GPU 사용률이 Baseline 구간 평균(89%)의 80% 아래로 5분 넘게 내려간 구간을 병목으로 봅니다.</Note>
          </Tab>
          <Tab label="상관관계">
            <DataTable
              minWidth={860}
              columns={[
                { name: "지표 A", weight: 14 },
                { name: "지표 B", weight: 18 },
                { name: "상관계수", weight: 15 },
                { name: "시차", weight: 17 },
                { name: "해석", weight: 36 },
              ]}
              rows={correlations.map((c) => [
                c.a,
                c.b,
                <Bar
                  value={Math.round(Math.abs(c.r) * 100)}
                  tone={Math.abs(c.r) >= 0.8 ? "bad" : Math.abs(c.r) >= 0.5 ? "warn" : "default"}
                  label={c.r.toFixed(2)}
                  width={56}
                />,
                c.lag === "없음" ? <Dim>없음</Dim> : c.lag,
                c.read,
              ])}
            />
            <Note kind="blue">
              Storage 지연이 먼저 오르고 GPU 사용률이 뒤따라 떨어집니다. iowait는 Storage 지연과 거의 같이 움직여, 'DataLoader CPU 부족'은 독립된 원인이 아니라
              Storage 지연의 결과일 가능성이 있습니다.
            </Note>
            <Note>
              상관관계는 원인을 증명하지 않습니다. '확인됨'은 직접 측정이나 벤치마크로 뒷받침된 원인에만 붙입니다. 계수는 15초 간격 값으로 {period} 동안
              계산했습니다.
            </Note>
          </Tab>
          <Tab label="조치 전후">
            <Steps
              items={[
                { label: "Baseline 측정", state: "done", sub: "12-16 벤치마크 · 정상" },
                { label: "성능 저하 탐지", state: "done", sub: "13:20 · Baseline의 43%" },
                { label: "병목 분석", state: "done", sub: "Storage 읽기 지연 (확인됨)" },
                { label: "조치", state: snapshot ? "now" : "todo", sub: snapshot ? "요청됨 · 유지보수 작업에서 진행" : "권장 조치를 요청하면 시작" },
                { label: "재측정으로 검증", state: "todo", sub: "조치 후 같은 벤치마크 실행" },
              ]}
            />
            <SubTitle>{`이번 조치 · ${target.name}`}</SubTitle>
            <DataTable
              minWidth={760}
              columns={[
                { name: "지표", weight: 26 },
                { name: "Baseline", weight: 16, align: "right" },
                { name: "조치 전", weight: 18, align: "right" },
                { name: "조치 후", weight: 18, align: "right" },
                { name: "변화", weight: 22 },
              ]}
              rows={[
                ["GPU 사용률", "89%", snapshot ? "39%" : <Dim>저장 전</Dim>, <Dim>측정 전</Dim>, <Dim>-</Dim>],
                ["학습 처리량", "2,410 img/s", snapshot ? "1,040 img/s" : <Dim>저장 전</Dim>, <Dim>측정 전</Dim>, <Dim>-</Dim>],
                ["Storage Read p99", "2.1 ms", snapshot ? "41 ms" : <Dim>저장 전</Dim>, <Dim>측정 전</Dim>, <Dim>-</Dim>],
                ["NVMe 벤치마크 (fio)", "800K IOPS", snapshot ? "612K IOPS" : <Dim>저장 전</Dim>, <Dim>측정 전</Dim>, <Dim>-</Dim>],
              ]}
            />
            <Note kind={snapshot ? "blue" : "gray"}>
              {snapshot
                ? `조치 전 지표를 ${snapshot}에 저장했습니다. 조치가 끝나면 재측정해 조치 후 값을 채웁니다.`
                : "권장 조치를 요청하면 그 시점의 지표를 '조치 전'으로 저장합니다. 지금 저장만 해 둘 수도 있습니다."}
            </Note>
            <Actions>
              {!snapshot && (
                <Button
                  onClick={() => {
                    setSnapshot(now().slice(5, 16));
                    toast("지금의 지표를 조치 전 값으로 저장했습니다.");
                  }}
                >
                  조치 전 지표 저장
                </Button>
              )}
              <Button to="/benchmark?kind=8">조치 후 NVMe 벤치마크로 재측정</Button>
            </Actions>
            <SubTitle>지난 조치의 결과</SubTitle>
            <DataTable
              minWidth={860}
              columns={[
                { name: "조치", weight: 28 },
                { name: "대상", weight: 19 },
                { name: "GPU 사용률", weight: 13, align: "right" },
                { name: "Baseline 대비", weight: 14, align: "right" },
                { name: "검증", weight: 26 },
              ]}
              rows={[
                ["데이터셋을 로컬 NVMe로 이동 (12-18)", "train-vit-02", "41% → 88%", "46% → 97%", <Status kind="ok">재측정으로 개선 확인</Status>],
                ["DataLoader worker 32 → 12 (12-11)", "train-seg-04", "58% → 61%", "64% → 66%", <Status kind="warn">효과 작음 · 원인 재분석</Status>],
                ["GPU 재장착 (12-21)", "gpu-node-01 / GPU 5", <Dim>-</Dim>, "98% → 24%", <Status kind="bad">재측정에서 악화 확인</Status>],
              ]}
            />
          </Tab>
          <Tab label="영역별 지표">
            <DataTable
              minWidth={820}
              columns={[
                { name: "영역", weight: 11 },
                { name: "지표", weight: 24 },
                { name: "현재", weight: 13, align: "right" },
                { name: "Baseline", weight: 14, align: "right" },
                { name: "기준", weight: 15, align: "right" },
                { name: "판정", weight: 23 },
              ]}
              rows={[
                ["GPU", "연산 사용률", "39%", "89%", <>&gt; 80%</>, <Status kind="warn">GPU 대기 중</Status>],
                ["GPU", "메모리 사용률", "78%", "77%", <>&lt; 95%</>, <Status kind="ok">정상</Status>],
                ["CPU", "iowait", "34%", "3%", <>&lt; 5%</>, <Status kind="bad">초과</Status>],
                ["CPU", "Throttling", "0.2%", "0.2%", <>&lt; 1%</>, <Status kind="ok">정상</Status>],
                ["NUMA", "Remote Memory Access", "4.1%", "3.8%", <>&lt; 10%</>, <Status kind="ok">정상</Status>],
                ["PCIe", "Host-GPU 전송량", "2.1 GB/s", "5.2 GB/s", <>&lt; 25 GB/s</>, <Status kind="ok">여유</Status>],
                ["Network", "Packet Drop", "0", "0", "0", <Status kind="warn">일부 미수집</Status>],
                ["Storage", "Read Latency p99", "41 ms", "2.1 ms", <>&lt; 5 ms</>, <Status kind="bad">초과</Status>],
                ["Storage", "Throughput", "310 MB/s", "2,240 MB/s", <>&gt; 2,000 MB/s</>, <Status kind="bad">미달</Status>],
              ]}
            />
            <Note>Baseline은 12-16 벤치마크 직후 같은 Workload가 정상으로 돌던 1시간의 평균입니다.</Note>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
