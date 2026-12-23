// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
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
  Tiles,
  Tab,
  TabPanel,
  Dim,
  toast,
  useAction,
} from "@/components";
import { useState } from "react";

type Group = {
  name: string;
  level: string;
  target: string;
  since: string;
  state: string;
  cause: string;
  report?: boolean;
  events: ["ok" | "warn" | "bad" | "skip", string, string][];
};
const initialGroups: Group[] = [
  {
    name: "GPU 장애 · Xid 79",
    level: "치명",
    target: "gpu-node-03 / GPU 2",
    since: "2026-12-23 09:14:52",
    state: "발생 중",
    cause: "Double Bit ECC (Xid 48)",
    report: true,
    events: [
      ["bad", "Xid 48 Double Bit ECC", "09:14:49 · 근본 원인"],
      ["bad", "PCIe AER Fatal", "09:14:51"],
      ["bad", "Xid 79 Fallen off the bus", "09:14:52"],
      ["warn", "DCGM 수집 실패", "09:15:00 · 파생"],
      ["warn", "libvirt 장치 오류 4건", "09:14:53 · 파생"],
      ["warn", "Instance ERROR 1건", "09:15:20 · 파생"],
    ],
  },
  {
    name: "GPU 온도 임계 근접",
    level: "경고",
    target: "gpu-node-12 / GPU 4",
    since: "2026-12-23 11:40:05",
    state: "발생 중",
    cause: "Rack R21 흡기 온도 상승",
    events: [
      ["warn", "Rack R21 흡기 31℃", "11:32:10 · 근본 원인 추정"],
      ["warn", "GPU 4 온도 83℃", "11:40:05 · 임계 85℃"],
    ],
  },
  {
    name: "NVMe 수명 주의",
    level: "경고",
    target: "gpu-node-03 / nvme2n1",
    since: "2026-12-21 02:00:00",
    state: "확인됨",
    cause: "Wear 82%",
    events: [["warn", "NVMe Wear 82%", "12-21 02:00 · 교체 권장 80%"]],
  },
];

export default function AlertsPage() {
  const [groups, setGroups] = useState(initialGroups);
  const [picked, setPicked] = useState(0);
  const [channels, setChannels] = useState<[string, string][]>([
    ["Slack", "#gpu-ops"],
    ["Email", "gpu-ops 그룹"],
    ["전화", "당직자 (치명만)"],
  ]);
  const [rules, setRules] = useState<Record<string, string>[]>([]);
  const [dialog, ask] = useAction();
  const group = groups[picked];
  const ack = (n: number) => {
    setGroups((list) => list.map((g, i) => (i === n ? { ...g, state: "확인됨" } : g)));
    toast(`${groups[n].name} 알림을 확인 처리했습니다.`);
  };
  const addChannel = () =>
    ask({
      title: "알림 채널 추가",
      submitLabel: "추가",
      fields: [
        { name: "kind", label: "종류", type: "select", options: ["Slack", "Email", "Webhook", "전화"] },
        { name: "to", label: "받는 곳", placeholder: "예: #gpu-alerts" },
        { name: "level", label: "보낼 심각도", type: "select", options: ["전체", "경고 이상", "치명만"], defaultValue: "경고 이상" },
      ],
      onConfirm: (v) => {
        if (channels.some(([k, to]) => k === v.kind && to.startsWith(v.to))) return "같은 채널이 이미 있습니다.";
        setChannels((list) => [...list, [v.kind, v.level === "전체" ? v.to : `${v.to} (${v.level})`]]);
      },
      done: "알림 채널을 추가했습니다.",
    });
  const addRule = () =>
    ask({
      title: "알림 규칙 추가",
      submitLabel: "추가",
      fields: [
        { name: "name", label: "규칙 이름", placeholder: "예: GPU 전력 초과" },
        { name: "expr", label: "조건", placeholder: "예: 전력 > 380 W, 5분 지속" },
        { name: "level", label: "심각도", type: "select", options: ["경고", "치명"] },
      ],
      onConfirm: (v) => {
        setRules((list) => [...list, v]);
      },
      done: "알림 규칙을 추가했습니다. 알림 규칙 표의 맨 위에 보입니다.",
    });
  return (
    <Page
      title="모니터링 · 알림"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      <Tiles
        items={[
          { label: "활성 알림", value: "9" },
          { label: "그룹화 후", value: "3", sub: "같은 원인 묶음" },
          { label: "치명", value: "1", kind: "bad" },
          { label: "경고", value: "2", kind: "warn" },
          { label: "수집 대상", value: "8 / 8", kind: "ok", sub: "Host" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="이벤트 상관관계">
              <KV
                labelWidth={104}
                items={[
                  ["그룹", group.name],
                  ["묶인 알림", `${group.events.length}건`],
                  ["추정 근본 원인", group.cause],
                ]}
              />
              <Checklist items={group.events.map(([state, text, sub]) => ({ state, text, sub }))} />
              <Actions>
                {group.report ? <Button to="/diagnostics">진단 리포트</Button> : <Dim>이 그룹은 진단 리포트가 없습니다.</Dim>}
                {group.state === "발생 중" && <Button onClick={() => ack(picked)}>확인 처리</Button>}
              </Actions>
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="활성 알림">
            <DataTable
              minWidth={800}
              selected={picked}
              onSelect={setPicked}
              columns={[
                { name: "알림 그룹", weight: 28 },
                { name: "심각도", weight: 11 },
                { name: "알림 수", weight: 9, align: "right" },
                { name: "대상", weight: 20 },
                { name: "시작 일시", weight: 20 },
                { name: "상태", weight: 12 },
              ]}
              rows={groups.map((g) => [
                g.report ? <L to="/diagnostics">{g.name}</L> : g.name,
                <Tag kind={g.level === "치명" ? "red" : "gray"}>{g.level}</Tag>,
                String(g.events.length),
                g.target,
                <Num>{g.since}</Num>,
                <Status kind={g.state === "확인됨" ? "warn" : g.level === "치명" ? "bad" : "warn"}>{g.state}</Status>,
              ])}
            />
          </Tab>
          <Tab
            label="알림 규칙"
            actions={
              <>
                <Button icon="add" onClick={addRule}>
                  규칙 추가
                </Button>
              </>
            }
          >
            <DataTable
              minWidth={860}
              columns={[
                { name: "규칙", weight: 22 },
                { name: "조건", weight: 30 },
                { name: "지속", weight: 9, align: "right" },
                { name: "심각도", weight: 11 },
                { name: "채널", weight: 16 },
                { name: "사용", weight: 12 },
              ]}
              rows={[
                ...rules.map((r) => [
                  r.name,
                  <Mono>{r.expr}</Mono>,
                  "-",
                  <Tag kind={r.level === "치명" ? "red" : "gray"}>{r.level}</Tag>,
                  "Slack",
                  <Status kind="ok">사용</Status>,
                ]),
                [
                  "GPU 온도",
                  <>
                    <Mono>temp &gt;= 83</Mono>
                  </>,
                  "5분",
                  <>
                    <Tag>경고</Tag>
                  </>,
                  "Slack, Email",
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "GPU 메모리",
                  <>
                    <Mono>mem_used / total &gt; 0.95</Mono>
                  </>,
                  "10분",
                  <>
                    <Tag>경고</Tag>
                  </>,
                  "Slack",
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "GPU 유휴",
                  <>
                    <Mono>util &lt; 5 and allocated</Mono>
                  </>,
                  "6시간",
                  <>
                    <Tag>정보</Tag>
                  </>,
                  "Email",
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "전력 제한",
                  <>
                    <Mono>power_violation &gt; 0</Mono>
                  </>,
                  "5분",
                  <>
                    <Tag>경고</Tag>
                  </>,
                  "Slack",
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "Xid 치명",
                  <>
                    <Mono>xid in (48, 74, 79, 95)</Mono>
                  </>,
                  "즉시",
                  <>
                    <Tag kind="red">치명</Tag>
                  </>,
                  "Slack, 전화",
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "PCIe Link 저하",
                  <>
                    <Mono>link_width &lt; max_width</Mono>
                  </>,
                  "즉시",
                  <>
                    <Tag>경고</Tag>
                  </>,
                  "Slack",
                  <>
                    <Status kind="off">중지</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="Metrics 수집">
            <DataTable
              minWidth={860}
              columns={[
                { name: "Exporter", weight: 22 },
                { name: "지표", weight: 34 },
                { name: "대상", weight: 10, align: "right" },
                { name: "주기", weight: 9, align: "right" },
                { name: "마지막 수집", weight: 13 },
                { name: "상태", weight: 12 },
              ]}
              rows={[
                [
                  "DCGM Exporter",
                  "Utilization, Memory, Temperature, Power",
                  "7 / 8",
                  "15초",
                  <>
                    <Num>14:05:45</Num>
                  </>,
                  <>
                    <Status kind="warn">1대 실패</Status>
                  </>,
                ],
                [
                  "Node Exporter",
                  "CPU, Memory, Disk, Network",
                  "8 / 8",
                  "15초",
                  <>
                    <Num>14:05:44</Num>
                  </>,
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "RDMA Exporter",
                  "RDMA, InfiniBand Port Counter",
                  "5 / 5",
                  "30초",
                  <>
                    <Num>14:05:30</Num>
                  </>,
                  <>
                    <Status kind="ok">정상</Status>
                  </>,
                ],
                [
                  "DCGM (PCIe)",
                  "PCIe Tx/Rx, Replay Counter",
                  "7 / 8",
                  "15초",
                  <>
                    <Num>14:05:45</Num>
                  </>,
                  <>
                    <Status kind="warn">1대 실패</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab
            label="알림 채널"
            actions={
              <Button icon="add" onClick={addChannel}>
                채널 추가
              </Button>
            }
          >
            <KV labelWidth={88} items={[...channels, ["중복 억제", "같은 그룹 30분"]]} />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
