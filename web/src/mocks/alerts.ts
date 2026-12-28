import type { StatusKind } from "@/components";

// 확인이 필요한 일의 목업. 헤더의 알림과 개요가 같은 목록을 쓴다.
export type Alert = { kind: Extract<StatusKind, "warn" | "bad">; title: string; sub: string; to: string };

export const alerts: Alert[] = [
  { kind: "bad", title: "Xid 79 발생", sub: "gpu-node-03 · GPU 2 · 2026-12-23 09:14:52", to: "/diagnostics" },
  { kind: "bad", title: "노드 연결 끊김", sub: "gpu-lab-01 · 2026-12-22 19:30:40 이후", to: "/nodes" },
  { kind: "warn", title: "Orphan mdev 3건", sub: "gpu-node-21 · OpenStack에 없는 mdev", to: "/reconcile" },
  { kind: "warn", title: "구성 Drift 2 Host", sub: "gpu-node-12, gpu-node-22 · Driver 버전", to: "/config" },
  { kind: "warn", title: "PCIe Link 저하", sub: "gpu-node-01 · GPU 5 · Gen4 ×8", to: "/hosts/gpu-node-01/topology" },
  { kind: "warn", title: "승인 대기 작업 1건", sub: "gpu-node-03 · GPU Reset", to: "/maintenance" },
];
