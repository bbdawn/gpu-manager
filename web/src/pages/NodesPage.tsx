import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNodes } from "@/api/nodes";
import type { ConnectionMethod, ConnectionState, Node } from "@/api/types";
import {
  Actions,
  Button,
  Checklist,
  DataTable,
  Dim,
  KV,
  L,
  Note,
  Num,
  Page,
  Panel,
  Split,
  Status,
  Tag,
  Tiles,
  Toolbar,
  toast,
  useAction,
  type StatusKind,
} from "@/components";
import { updateNode } from "@/mocks/nodes";
import { now } from "@/mocks/ops";

// 이 화면은 목업 화면들과 달리 API 계층(useNodes)을 거쳐 데이터를 받는다.
// 다른 화면을 실제 데이터로 바꿀 때 이 구조를 따른다.

const methodLabel: Record<ConnectionMethod, string> = { agent: "Agent", "agent-relay": "Agent · 중계", ssh: "SSH 직접", "ssh-bastion": "SSH · Bastion" };
const stateView: Record<ConnectionState, { kind: StatusKind; label: string }> = {
  connected: { kind: "ok", label: "연결됨" },
  slow: { kind: "warn", label: "응답 지연" },
  "auth-failed": { kind: "bad", label: "인증 실패" },
  disconnected: { kind: "bad", label: "연결 끊김" },
};
const isAgent = (n: Node) => n.method === "agent" || n.method === "agent-relay";
const needsCheck = (n: Node) => n.state === "auth-failed" || n.state === "disconnected";

const profilesBy: Record<ConnectionMethod, string[]> = {
  agent: ["agent-pangyo"],
  "agent-relay": ["agent-relay-b"],
  ssh: ["ssh-lab"],
  "ssh-bastion": ["ssh-pangyo-a", "ssh-dr"],
};

function PathPanel({ node }: { node: Node }) {
  const agent = isAgent(node);
  const client = useQueryClient();
  const [dialog, ask] = useAction();
  const [tested, setTested] = useState<Record<string, string>>({});
  const refresh = () => void client.invalidateQueries({ queryKey: ["nodes"] });
  // 목업의 연결 테스트: 경로에 실패 단계가 없으면 성공으로 보고 마지막 응답 시각을 갱신한다.
  const test = () => {
    const at = now().slice(11);
    const failed = node.path?.find((p) => p.state === "bad");
    setTested((t) => ({ ...t, [node.name]: at }));
    if (failed) return toast(`${node.name} 연결 테스트 실패: ${failed.label} (${failed.detail})`);
    updateNode(node.name, { lastSeen: at, state: "connected" });
    refresh();
    toast(`${node.name} 연결 테스트를 통과했습니다.`);
  };
  const change = () =>
    ask({
      title: `${node.name} 접속 방식 변경`,
      submitLabel: "변경",
      fields: [
        { name: "method", label: "접속 방식", type: "select", options: Object.values(methodLabel), defaultValue: methodLabel[node.method] },
        {
          name: "profile",
          label: "접속 프로필",
          type: "select",
          options: Object.values(profilesBy).flat(),
          defaultValue: node.profile,
          hint: "프로필이 경유지와 인증 정보를 정합니다.",
        },
      ],
      onConfirm: (v) => {
        const method = (Object.keys(methodLabel) as ConnectionMethod[]).find((k) => methodLabel[k] === v.method)!;
        if (!profilesBy[method].includes(v.profile))
          return `${v.profile} 프로필은 ${v.method} 방식에 쓸 수 없습니다. (${profilesBy[method].join(", ")} 중에서 골라 주세요.)`;
        // 방식을 바꾸면 이전 경로의 실패 기록은 의미가 없으므로 지우고 다시 테스트하게 한다.
        updateNode(node.name, {
          method,
          profile: v.profile,
          via: method === "ssh-bastion" ? "bastion-dr" : method === "agent-relay" ? "relay-b" : null,
          path: undefined,
          pathNote: undefined,
          state: "slow",
        });
        refresh();
      },
      done: `${node.name}의 접속 방식을 바꿨습니다. 연결 테스트로 확인해 주세요.`,
    });
  return (
    <Panel title={`${node.name} 접속 경로`}>
      {dialog}
      {node.path ? (
        <Checklist items={node.path.map((p) => ({ state: p.state, text: p.label, sub: p.detail }))} />
      ) : (
        <Note kind="green">모든 단계가 정상입니다.</Note>
      )}
      {node.pathNote && <Note kind="red">{node.pathNote}</Note>}
      <KV
        labelWidth={96}
        items={[
          ["접속 방식", methodLabel[node.method] + (node.via ? " 경유" : "")],
          ["접속 프로필", <L to="/profiles">{node.profile}</L>],
          ["조회 주기", agent ? "실시간" : "60초"],
          ["실시간 이벤트", agent ? "지원" : "지원 안 함"],
        ]}
      />
      <Actions>
        <Button variant="primary" onClick={test}>
          연결 테스트
        </Button>
        <Button onClick={change}>접속 방식 변경</Button>
      </Actions>
      {tested[node.name] && <Note>{`마지막 연결 테스트 ${tested[node.name]}`}</Note>}
    </Panel>
  );
}

export default function NodesPage() {
  const { data, isPending, isError, refetch } = useNodes();
  const [picked, setPicked] = useState<string | null>(null);
  const nodes = data?.items ?? [];
  // 고른 노드가 없으면 확인이 필요한 첫 노드를 보여준다.
  const selected = nodes.find((n) => n.name === picked) ?? nodes.find(needsCheck) ?? nodes[0];
  const count = (f: (n: Node) => boolean) => String(nodes.filter(f).length);

  return (
    <Page
      title="노드 접속"
      actions={
        <Button variant="primary" icon="add" to="/nodes/new">
          노드 등록
        </Button>
      }
    >
      {isError && <Note kind="red">노드 목록을 불러오지 못했습니다. 새로 고침을 눌러 다시 시도해 주세요.</Note>}
      <Tiles
        items={[
          { label: "연결됨", value: count((n) => n.state === "connected"), kind: "ok" },
          { label: "응답 지연", value: count((n) => n.state === "slow"), kind: "warn" },
          { label: "확인 필요", value: count(needsCheck), kind: "bad" },
          { label: "Agent", value: count(isAgent) },
          { label: "SSH", value: count((n) => !isAgent(n)) },
        ]}
      />
      <Split side={selected && <PathPanel node={selected} />}>
        <Panel label="노드 목록">
          <Toolbar
            placeholder="노드 이름 또는 IP를 입력해 주세요."
            chips={["전체", "Agent", "SSH", "확인 필요만"]}
            match={{ "확인 필요만": (r) => r.kinds.includes("bad") }}
            right={
              <Button icon="refresh" onClick={() => void refetch()}>
                새로 고침
              </Button>
            }
          />
          {isPending ? (
            <p>노드 목록을 불러오는 중입니다.</p>
          ) : (
            <DataTable
              minWidth={900}
              selected={selected ? nodes.indexOf(selected) : undefined}
              columns={[
                { name: "노드", weight: 14 },
                { name: "사이트", weight: 11 },
                { name: "접속 방식", weight: 15 },
                { name: "경유", weight: 14 },
                { name: "접속 프로필", weight: 15 },
                { name: "마지막 응답", weight: 15 },
                { name: "연결 상태", weight: 16 },
              ]}
              rows={nodes.map((n) => [
                <button
                  type="button"
                  onClick={() => setPicked(n.name)}
                  style={{ border: 0, padding: 0, background: "none", color: "var(--brand-strong)", font: "inherit" }}
                >
                  {n.name}
                </button>,
                n.site,
                <Tag kind={isAgent(n) ? "blue" : "gray"}>{methodLabel[n.method]}</Tag>,
                n.via ?? <Dim>직접</Dim>,
                n.profile,
                <Num>{n.lastSeen}</Num>,
                <Status kind={stateView[n.state].kind}>{stateView[n.state].label}</Status>,
              ])}
            />
          )}
        </Panel>
      </Split>
    </Page>
  );
}
