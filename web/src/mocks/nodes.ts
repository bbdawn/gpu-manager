import type { Node } from "@/api/types";

export let nodes: Node[] = [
  { name: "gpu-node-01", site: "판교 A존", method: "agent", via: null, profile: "agent-pangyo", lastSeen: "14:05:58", state: "connected" },
  { name: "gpu-node-02", site: "판교 A존", method: "agent", via: null, profile: "agent-pangyo", lastSeen: "14:05:57", state: "connected" },
  { name: "gpu-node-03", site: "판교 A존", method: "ssh-bastion", via: "bastion-a", profile: "ssh-pangyo-a", lastSeen: "14:05:10", state: "connected" },
  { name: "gpu-node-11", site: "판교 B존", method: "agent-relay", via: "relay-b", profile: "agent-relay-b", lastSeen: "14:05:55", state: "connected" },
  { name: "gpu-node-12", site: "판교 B존", method: "agent-relay", via: "relay-b", profile: "agent-relay-b", lastSeen: "14:04:31", state: "slow" },
  { name: "gpu-node-21", site: "대전 DR", method: "ssh-bastion", via: "bastion-dr", profile: "ssh-dr", lastSeen: "14:05:02", state: "connected" },
  {
    name: "gpu-node-22",
    site: "대전 DR",
    method: "ssh-bastion",
    via: "bastion-dr",
    profile: "ssh-dr",
    lastSeen: "13:12:40",
    state: "auth-failed",
    path: [
      { state: "ok", label: "관리 서버", detail: "gpu-server · 10.10.0.5" },
      { state: "ok", label: "Bastion 접속", detail: "bastion-dr:22 · 41 ms" },
      { state: "ok", label: "노드 포트 도달", detail: "10.30.1.22:22 열림" },
      { state: "bad", label: "SSH 인증", detail: "publickey 거부 · gpumgr 계정" },
      { state: "skip", label: "gpu-manager 실행", detail: "이전 단계 실패로 건너뜀" },
    ],
    pathNote: "노드의 authorized_keys에 프로필 ssh-dr의 공개 키가 없습니다.",
  },
  {
    name: "gpu-lab-01",
    site: "연구실",
    method: "ssh",
    via: null,
    profile: "ssh-lab",
    lastSeen: "12-22 19:30",
    state: "disconnected",
    path: [
      { state: "ok", label: "관리 서버", detail: "gpu-server · 10.10.0.5" },
      { state: "bad", label: "노드 포트 도달", detail: "10.40.0.11:22 응답 없음" },
      { state: "skip", label: "SSH 인증", detail: "이전 단계 실패로 건너뜀" },
    ],
    pathNote: "노드가 꺼져 있거나 방화벽에서 22번 포트가 막혀 있습니다.",
  },
];

// 등록·변경. 목업이라 메모리에만 반영된다. 실제로는 POST/PUT /v1/nodes 가 이 자리를 맡는다.
export function addNode(node: Node): string | null {
  if (nodes.some((n) => n.name === node.name)) return `${node.name}은(는) 이미 등록된 노드입니다.`;
  nodes = [...nodes, node];
  return null;
}

export function updateNode(name: string, patch: Partial<Node>) {
  nodes = nodes.map((n) => (n.name === name ? { ...n, ...patch } : n));
}
