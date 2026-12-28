// 등록하면 노드 목업(mocks/nodes)과 Host 목업(mocks/infra)에 함께 들어간다. 실제로는 POST /v1/nodes 한 번이다.
import { useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { ConnectionMethod } from "@/api/types";
import { Actions, Button, Checklist, Code, Field, Grid, KV, MethodCard, Note, Page, Panel, Row, Split, toast } from "@/components";
import { addHost } from "@/mocks/infra";
import { addNode, nodes } from "@/mocks/nodes";
import { now } from "@/mocks/ops";

type Method = { key: ConnectionMethod; title: string; sub: string; via: string | null; profile: string; facts: [string, string][]; steps: [string, string][] };
const agentFacts = (via: string): [string, string][] => [
  ["접속 방향", via],
  ["방화벽", "노드 → 관리 서버 8443번"],
  ["인증 정보", "노드별 인증서 (등록 시 발급)"],
  ["조회 주기", "실시간"],
  ["실시간 이벤트", "지원"],
  ["재부팅 후 MIG 복구", "Agent가 수행"],
];
const sshFacts = (via: string, fw: string): [string, string][] => [
  ["접속 방향", via],
  ["방화벽", fw],
  ["인증 정보", "관리 서버에만 보관"],
  ["조회 주기", "60초"],
  ["실시간 이벤트", "지원 안 함"],
  ["재부팅 후 MIG 복구", "관리 서버가 수행"],
];
const methods: Method[] = [
  {
    key: "agent",
    title: "Agent",
    sub: "노드가 관리 서버로 접속",
    via: null,
    profile: "agent-pangyo",
    facts: agentFacts("노드 → 관리 서버"),
    steps: [
      ["등록 토큰 발급", "24시간 유효"],
      ["Agent 접속 대기", "노드에서 설치 명령 실행 후 연결"],
      ["GPU 조회", "첫 접속 때 수집"],
    ],
  },
  {
    key: "agent-relay",
    title: "Agent · 중계 경유",
    sub: "망 분리 구간에 중계 서버",
    via: "relay-b",
    profile: "agent-relay-b",
    facts: agentFacts("노드 → 중계 서버 → 관리 서버"),
    steps: [
      ["등록 토큰 발급", "24시간 유효"],
      ["중계 서버 도달", "relay-b:8443 · 12 ms"],
      ["Agent 접속 대기", "노드에서 설치 명령 실행 후 연결"],
    ],
  },
  {
    key: "ssh",
    title: "SSH 직접",
    sub: "관리 서버가 노드로 접속",
    via: null,
    profile: "ssh-lab",
    facts: sshFacts("관리 서버 → 노드", "관리 서버 → 노드 22번"),
    steps: [
      ["관리 서버 → 노드", "22번 포트 열림"],
      ["SSH 인증", "gpumgr 계정 · publickey"],
      ["sudo 권한", "Allowlist 명령만 허용"],
      ["GPU 조회", "A100 × 8 · Driver 550.90.07"],
    ],
  },
  {
    key: "ssh-bastion",
    title: "SSH · Bastion 경유",
    sub: "Bastion을 거쳐 노드로 접속",
    via: "bastion-dr",
    profile: "ssh-dr",
    facts: sshFacts("관리 서버 → Bastion → 노드", "Bastion → 노드 22번"),
    steps: [
      ["관리 서버 → Bastion", "bastion-dr:22 · 39 ms"],
      ["Bastion → 노드", "22번 포트 열림"],
      ["SSH 인증", "gpumgr 계정 · publickey"],
      ["sudo 권한", "Allowlist 명령만 허용"],
      ["GPU 조회", "A100 × 8 · Driver 550.90.07"],
    ],
  },
];

export default function NodeRegisterPage() {
  const [index, setIndex] = useState(3);
  const [testedAt, setTestedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const client = useQueryClient();
  const method = methods[index];
  const isAgent = method.key.startsWith("agent");

  return (
    <Page title="노드 등록" collected={false} crumb={{ to: "/nodes", label: "노드 접속" }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k, x]) => [k, String(x).trim()]));
          const rejected = (nodes.some((n) => n.name === v.name) ? `${v.name}은(는) 이미 등록된 노드입니다.` : null) ?? addHost(v.name, isAgent);
          if (rejected) return setError(rejected);
          addNode({
            name: v.name,
            site: v.site || "미지정",
            method: method.key,
            via: method.via,
            profile: v.profile || method.profile,
            lastSeen: now().slice(11),
            state: "connected",
          });
          void client.invalidateQueries({ queryKey: ["nodes"] });
          toast(`${v.name}을(를) 등록했습니다. Host 상세에서 Rack 위치를 지정해 주세요.`);
          void navigate("/nodes");
        }}
      >
        <Split
          side={
            <>
              <Panel title={method.title}>
                <KV labelWidth={132} items={method.facts} />
                {!isAgent && <Note kind="blue">SSH 키는 화면에 표시하지 않습니다. 프로필에서 교체만 할 수 있습니다.</Note>}
              </Panel>
              {isAgent && (
                <Panel title="Agent 등록 명령">
                  <Code>{`curl -fsS https://gpu-server:8443/install.sh \\
  | sudo sh -s -- --token <1회용 토큰>`}</Code>
                  <Note>이 명령을 노드에서 실행합니다. 토큰은 24시간 후 만료됩니다.</Note>
                </Panel>
              )}
            </>
          }
        >
          <Panel title="접속 방식">
            <Row>
              {methods.map((m, i) => (
                <MethodCard key={m.key} title={m.title} sub={m.sub} selected={i === index} onSelect={() => setIndex(i)} />
              ))}
            </Row>
          </Panel>
          <Panel title="노드 정보">
            <Grid minWidth={300}>
              <Field label="노드 이름" name="name" required value="gpu-node-23" />
              <Field label="사이트" name="site" value="대전 DR" />
              {!isAgent && <Field label="노드 주소" name="address" required value="10.30.1.23" />}
              {!isAgent && <Field label="SSH 포트" name="port" value="22" />}
              <Field key={method.key} label="접속 프로필" name="profile" value={method.profile} />
              <Field label="설명" name="note" placeholder="설명을 입력해 주세요." />
            </Grid>
          </Panel>
          <Panel title="연결 테스트">
            <Checklist items={method.steps.map(([text, sub]) => ({ state: "ok" as const, text, sub }))} />
            {testedAt && <Note kind="green">{`${testedAt}에 다시 테스트했습니다. ${method.steps.length}단계 모두 통과.`}</Note>}
            {error && <Note kind="red">{error}</Note>}
            <Actions>
              <Button variant="primary" submit>
                등록
              </Button>
              <Button icon="refresh" onClick={() => setTestedAt(now())}>
                다시 테스트
              </Button>
              <Button to="/nodes">취소</Button>
            </Actions>
          </Panel>
        </Split>
      </form>
    </Page>
  );
}
