// gpu-server 가 실제 노드에서 수집한 데이터. 목업 화면의 타입(types.ts)과 섞지 않는다.
// 서버의 internal/server/api 와 internal/inventory 를 손으로 옮긴 것이다. api/openapi.yaml 이 생기면 생성한 타입으로 바꾼다.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "./client";
import type { PathStep } from "./types";

export type LiveState = "pending" | "connected" | "slow" | "auth-failed" | "disconnected" | "error";

export type LiveNode = {
  name: string;
  site: string;
  method: "local" | "ssh";
  target: string;
  command: string;
  state: LiveState;
  /** 마지막으로 수집에 성공한 시각(RFC 3339). 없으면 "". */
  lastSeen: string;
  checkedAt: string;
  durationMs: number;
  path: PathStep[];
  pathNote?: string;
  error?: string;
  /** nvml | mock(개발용 가짜 GPU) | none(NVML 사용 불가) */
  source?: string;
  hostname?: string;
  driverVersion?: string;
  gpuCount: number;
  warnings: number;
};

export type Report = {
  schema: number;
  collectedAt: string;
  source: string;
  host: { hostname: string; os?: string; kernel?: string; arch: string };
  driverVersion?: string;
  gpus: {
    index: number;
    name: string;
    uuid: string;
    serial?: string;
    pciBusId: string;
    vendorId: string;
    productId: string;
    memTotalBytes: number;
    memUsedBytes: number;
    migCapable: boolean;
    migEnabled: boolean;
    migPending: boolean;
    migDevices: number;
    temperatureC?: number;
    utilizationPct?: number;
    powerWatts?: number;
  }[];
  pciDevices: { address: string; vendorId: string; productId: string; class: string; driver?: string; iommuGroup?: string; numaNode?: number }[];
  migProfiles: { gpu: number; name: string; id: string; free: number; total: number; slices: number; memoryMB: number }[];
  migInstances: { gpu: number; gi: string; ci?: string; profile: string; placement: string }[];
  mdevs: { uuid: string; pci: string; vm?: string; inUse: boolean }[];
  warnings: string[];
};

export type NodeInventory = { node: LiveNode; report: Report | null };
export type NewNode = { name: string; target: string; command: string; site: string };

const enc = encodeURIComponent;

/** 서버가 노드를 다시 수집하는 주기(기본 60초)보다 조금 자주 받아 온다. */
export function useLiveNodes() {
  return useQuery({ queryKey: ["live", "nodes"], queryFn: () => request<{ items: LiveNode[] }>("/v1/nodes"), refetchInterval: 30_000 });
}

/** 모든 노드와 각 노드의 마지막 성공 수집 결과. 여러 노드에 걸친 화면(GPU 목록, MIG, Passthrough, 정합성)이 쓴다. */
export function useInventory() {
  return useQuery({ queryKey: ["live", "inventory"], queryFn: () => request<{ items: NodeInventory[] }>("/v1/inventory"), refetchInterval: 30_000 });
}

export function useNodeInventory(name: string) {
  return useQuery({
    queryKey: ["live", "inventory", name],
    queryFn: () => request<NodeInventory>(`/v1/nodes/${enc(name)}/inventory`),
    refetchInterval: 30_000,
    // 없는 노드(404)는 다시 시도해도 같다.
    retry: false,
  });
}

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["live"] });
}

/** 등록 직후 서버가 한 번 수집하므로 응답까지 몇 초 걸릴 수 있다. */
export function useCreateNode() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (node: NewNode) => request<LiveNode>("/v1/nodes", { method: "POST", body: node }), onSettled: invalidate });
}

/** 지금 바로 다시 수집한다(연결 테스트). 수집이 실패해도 요청은 성공이고, 결과의 state 에 실패가 담긴다. */
export function useCollectNode() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (name: string) => request<LiveNode>(`/v1/nodes/${enc(name)}/collect`, { method: "POST" }), onSettled: invalidate });
}

export function useDeleteNode() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (name: string) => request<void>(`/v1/nodes/${enc(name)}`, { method: "DELETE" }), onSettled: invalidate });
}
