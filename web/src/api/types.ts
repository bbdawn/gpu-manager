// 서버 응답 타입. 지금은 손으로 썼고, api/openapi.yaml 이 생기면 거기서 생성한 타입으로 바꾼다.

export type ConnectionMethod = "agent" | "agent-relay" | "ssh" | "ssh-bastion";
export type ConnectionState = "connected" | "slow" | "auth-failed" | "disconnected";

export type PathStep = { state: "ok" | "bad" | "skip"; label: string; detail: string };

export type Node = {
  name: string;
  site: string;
  method: ConnectionMethod;
  /** 경유지(Bastion 또는 중계 서버). 직접 접속이면 null. */
  via: string | null;
  profile: string;
  lastSeen: string;
  state: ConnectionState;
  /** 접속 경로의 단계별 결과. 문제가 있는 노드에만 온다. */
  path?: PathStep[];
  pathNote?: string;
};

export type NodeList = { items: Node[] };
