// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
  Bar,
  Button,
  Checklist,
  DataTable,
  Grid,
  KV,
  Note,
  Page,
  Panel,
  Spark,
  Split,
  Status,
  Tiles,
  Tab,
  TabPanel,
  L,
  download,
  useAction,
} from "@/components";
import { useState } from "react";
import { allWorkloads } from "@/mocks/workloads";

const periods = ["최근 1시간", "최근 24시간", "최근 7일"];

export default function BottleneckPage() {
  const list = allWorkloads();
  const [name, setName] = useState("train-llm-01");
  const [period, setPeriod] = useState(periods[1]);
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
  return (
    <Page
      title="병목 분석"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      {target.name !== "train-llm-01" && <Note>{`${target.name}의 지표는 아직 수집 전입니다. 아래 수치는 예시(train-llm-01)입니다.`}</Note>}
      <Tiles
        items={[
          { label: "GPU", value: "여유", kind: "ok", sub: "사용률 39%" },
          { label: "CPU", value: "주의", kind: "warn", sub: "iowait 34%" },
          { label: "NUMA", value: "정상", kind: "ok" },
          { label: "PCIe", value: "정상", kind: "ok" },
          { label: "Network", value: "정상", kind: "ok" },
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
                  ["데이터 출처", "DCGM, Node Exporter"],
                ]}
              />
              <Actions>
                <Button onClick={change}>대상 변경</Button>
                <Button to={`/hosts/${target.host}/topology`}>Host 토폴로지</Button>
              </Actions>
            </Panel>
            <Panel title="권장 조치">
              <Checklist
                items={[
                  { state: "warn", text: "데이터셋을 nvme0n1로 이동", sub: "nvme2n1은 Wear 82%로 성능이 저하됐습니다." },
                  { state: "warn", text: "DataLoader worker 수 조정", sub: "현재 32, vCPU 16" },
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
              <>
                <Button
                  icon="description"
                  onClick={() =>
                    download(
                      `bottleneck-${target.name}.md`,
                      `# 병목 분석: ${target.name}\n\n- Host: ${target.host}\n- GPU: ${target.gpu} (${target.resource})\n- 기간: ${period}\n- 판정: Storage 병목 (p99 41 ms)\n`,
                    )
                  }
                >
                  리포트 생성
                </Button>
              </>
            }
          >
            <DataTable
              minWidth={760}
              columns={[
                { name: "순위", weight: 7, align: "right" },
                { name: "추정 원인", weight: 27 },
                { name: "기여도", weight: 22 },
                { name: "근거", weight: 44 },
              ]}
              rows={[
                [
                  "1",
                  "Storage 읽기 지연",
                  <>
                    <Bar value={62} tone="bad" width={64} />
                  </>,
                  "nvme2n1 p99 41 ms, 큐 깊이 128 포화",
                ],
                [
                  "2",
                  "DataLoader CPU 부족",
                  <>
                    <Bar value={24} tone="warn" width={64} />
                  </>,
                  "vCPU 16 중 iowait 34%, Load 22.4",
                ],
                [
                  "3",
                  "Remote NUMA 접근",
                  <>
                    <Bar value={9} width={64} />
                  </>,
                  "numa_miss 4.1%",
                ],
                [
                  "4",
                  "Network",
                  <>
                    <Bar value={5} width={64} />
                  </>,
                  "Drop 0, 대역 12% 사용",
                ],
              ]}
            />
            <Note kind="blue">GPU 사용률이 13:20부터 90%에서 39%로 떨어졌고, 같은 시각 iowait가 3%에서 34%로 올랐습니다.</Note>
            <Grid minWidth={300}>
              <Spark label="GPU 사용률" unit="%" values={[91, 88, 90, 86, 62, 41, 38, 44, 40, 36, 39, 42, 37, 41, 35, 38, 40, 36, 39, 37, 41, 38, 36, 39]} />
              <Spark
                label="CPU iowait"
                unit="%"
                tone="bad"
                values={[2, 3, 2, 4, 18, 31, 35, 30, 33, 37, 34, 31, 36, 33, 38, 35, 33, 36, 34, 36, 32, 35, 37, 34]}
              />
            </Grid>
          </Tab>
          <Tab label="영역별 지표">
            <DataTable
              minWidth={760}
              columns={[
                { name: "영역", weight: 12 },
                { name: "지표", weight: 28 },
                { name: "현재", weight: 16, align: "right" },
                { name: "기준", weight: 16, align: "right" },
                { name: "판정", weight: 28 },
              ]}
              rows={[
                [
                  "GPU",
                  "연산 사용률",
                  "39%",
                  <>&gt; 80%</>,
                  <>
                    <Status kind="warn">GPU 대기 중</Status>
                  </>,
                ],
                [
                  "GPU",
                  "메모리 사용률",
                  "78%",
                  <>&lt; 95%</>,
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "CPU",
                  "iowait",
                  "34%",
                  <>&lt; 5%</>,
                  <>
                    <Status kind="bad">초과</Status>
                  </>,
                ],
                [
                  "CPU",
                  "Throttling",
                  "0.2%",
                  <>&lt; 1%</>,
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "NUMA",
                  "Remote Memory Access",
                  "4.1%",
                  <>&lt; 10%</>,
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "PCIe",
                  "Host-GPU 전송량",
                  "2.1 GB/s",
                  <>&lt; 25 GB/s</>,
                  <>
                    <Status kind="ok">여유</Status>
                  </>,
                ],
                [
                  "Network",
                  "Packet Drop",
                  "0",
                  "0",
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "Storage",
                  "Read Latency p99",
                  "41 ms",
                  <>&lt; 5 ms</>,
                  <>
                    <Status kind="bad">초과</Status>
                  </>,
                ],
                [
                  "Storage",
                  "Throughput",
                  "310 MB/s",
                  <>&gt; 2,000 MB/s</>,
                  <>
                    <Status kind="bad">미달</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
