// MIG 구성의 목업 저장소. 실제로는 NVML(GetGpuInstances, CreateGpuInstance 등)이 이 자리를 맡는다.
// 슬라이스는 compute 슬라이스 7칸 기준으로 단순화했다.
import { useSyncExternalStore } from "react";

export type MigProfile = { name: string; id: number; size: number; memory: string; starts: number[] };
export const profiles: MigProfile[] = [
  { name: "MIG 1g.10gb", id: 19, size: 1, memory: "9,728 MiB", starts: [0, 1, 2, 3, 4, 5, 6] },
  { name: "MIG 2g.20gb", id: 14, size: 2, memory: "19,968 MiB", starts: [0, 2, 4] },
  { name: "MIG 3g.40gb", id: 9, size: 3, memory: "40,192 MiB", starts: [0, 4] },
  { name: "MIG 7g.80gb", id: 0, size: 7, memory: "81,092 MiB", starts: [0] },
];
export const SLICES = 7;

export type MigInstance = { gi: number; ci: number; profile: string; start: number; size: number; uuid?: string; vm?: string };
export type MigGpu = { mode: "on" | "pending" | "off"; instances: MigInstance[] };

const inst = (gi: number, profile: string, start: number, vm?: string, uuid?: string): MigInstance => ({
  gi,
  ci: 0,
  profile: `MIG ${profile}`,
  start,
  size: profiles.find((p) => p.name === `MIG ${profile}`)!.size,
  vm,
  uuid,
});
const on = (...instances: MigInstance[]): MigGpu => ({ mode: "on", instances });
const off: MigGpu = { mode: "off", instances: [] };

export let migHosts: Record<string, MigGpu[]> = {
  "gpu-node-01": [
    on(inst(3, "2g.20gb", 0, "train-vit-02", "a41c…09be"), inst(5, "2g.20gb", 2, "train-vit-03", "77e0…c2d1"), inst(9, "1g.10gb", 4)),
    on(inst(1, "3g.40gb", 0, "infer-api-01", "c07a…41f2"), inst(2, "3g.40gb", 4, "infer-api-02", "5d19…aa03")),
    on(inst(0, "7g.80gb", 0, "batch-eval-04", "e3b8…7c10")),
    on(inst(7, "1g.10gb", 0, "notebook-21", "91fd…02a7"), inst(8, "1g.10gb", 2, "notebook-22", "0be4…d915"), inst(11, "1g.10gb", 4)),
    { mode: "pending", instances: [] },
    on(inst(7, "1g.10gb", 0, "notebook-23", "44c2…8e6b"), inst(8, "1g.10gb", 1)),
    off,
    off,
  ],
  "gpu-node-02": [
    on(inst(1, "3g.40gb", 0, "train-seg-01", "8a20…b3c4"), inst(2, "3g.40gb", 4, "train-seg-02", "d5e1…9f07")),
    on(inst(3, "2g.20gb", 0, "infer-ocr-01", "17ab…c6d2"), inst(5, "2g.20gb", 2)),
    on(inst(0, "7g.80gb", 0, "train-llm-03", "f09c…1e45")),
    on(inst(7, "1g.10gb", 0, "notebook-31", "2c6d…a870")),
    on(),
    on(inst(1, "3g.40gb", 0, "train-seg-03", "b7f3…5d29")),
    off,
    off,
  ],
  "gpu-node-21": [
    on(inst(7, "1g.10gb", 0), inst(8, "1g.10gb", 1)),
    on(),
    on(inst(1, "3g.40gb", 0, "dr-infer-01", "6e4a…0c81")),
    on(),
    on(inst(7, "1g.10gb", 0, "dr-note-01", "a9d0…f312"), inst(8, "1g.10gb", 1, "dr-note-02", "3b57…e6a4")),
    off,
    off,
    off,
  ],
};

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version += 1;
  listeners.forEach((l) => l());
};
export function useMig() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

const taken = (gpu: MigGpu) => {
  const used = Array<boolean>(SLICES).fill(false);
  gpu.instances.forEach((i) => used.fill(true, i.start, i.start + i.size));
  return used;
};
/** 슬라이스 배치도에 쓰는 연속 구간. */
export function sliceCells(gpu: MigGpu): [number, "used" | "free"][] {
  const cells: [number, "used" | "free"][] = [];
  const sorted = [...gpu.instances].sort((a, b) => a.start - b.start);
  let at = 0;
  for (const i of sorted) {
    if (i.start > at) cells.push([i.start - at, "free"]);
    cells.push([i.size, "used"]);
    at = i.start + i.size;
  }
  if (at < SLICES) cells.push([SLICES - at, "free"]);
  return cells;
}
/** 이 Profile 을 지금 놓을 수 있는 시작 위치들. */
export function freeStarts(gpu: MigGpu, p: MigProfile): number[] {
  if (gpu.mode !== "on") return [];
  const used = taken(gpu);
  return p.starts.filter((s) => used.slice(s, s + p.size).every((u) => !u));
}
/** 겹치지 않게 몇 개까지 만들 수 있는지. */
export function remaining(gpu: MigGpu, p: MigProfile): number {
  let n = 0;
  let at = -1;
  for (const s of freeStarts(gpu, p)) {
    if (s > at) {
      n += 1;
      at = s + p.size - 1;
    }
  }
  return n;
}

const update = (host: string, index: number, f: (g: MigGpu) => MigGpu) => {
  migHosts = { ...migHosts, [host]: migHosts[host].map((g, i) => (i === index ? f(g) : g)) };
  changed();
};

export function createInstance(host: string, index: number, profileName: string): MigInstance | string {
  const gpu = migHosts[host][index];
  const p = profiles.find((x) => x.name === profileName)!;
  const start = freeStarts(gpu, p)[0];
  if (gpu.mode !== "on") return "MIG 모드가 켜져 있지 않은 GPU입니다.";
  if (start === undefined) return `${p.name}을(를) 놓을 빈 슬라이스가 없습니다.`;
  const gi = Math.max(0, ...gpu.instances.map((i) => i.gi)) + 1;
  const created: MigInstance = { gi, ci: 0, profile: p.name, start, size: p.size };
  update(host, index, (g) => ({ ...g, instances: [...g.instances, created] }));
  return created;
}

export function deleteInstance(host: string, index: number, gi: number): string | null {
  const target = migHosts[host][index].instances.find((i) => i.gi === gi);
  if (!target) return "이미 삭제된 Instance입니다.";
  if (target.vm) return `VM ${target.vm}이(가) 사용 중이라 삭제할 수 없습니다.`;
  update(host, index, (g) => ({ ...g, instances: g.instances.filter((i) => i.gi !== gi) }));
  return null;
}

export function toggleMode(host: string, index: number): string | null {
  const gpu = migHosts[host][index];
  if (gpu.mode === "on" && gpu.instances.length) return "MIG Instance가 남아 있어 모드를 끌 수 없습니다. 먼저 Instance를 삭제해 주세요.";
  update(host, index, (g) => ({ ...g, mode: g.mode === "on" ? "off" : g.mode === "off" ? "pending" : "off" }));
  return null;
}

/** 전체 Host 의 Profile 별 생성 가능 수. 할당 현황 화면이 쓴다. */
export function totalRemaining(): { profile: MigProfile; total: number; free: number }[] {
  const gpus = Object.values(migHosts)
    .flat()
    .filter((g) => g.mode === "on");
  return profiles.map((p) => ({ profile: p, total: gpus.length * Math.floor(SLICES / p.size), free: gpus.reduce((n, g) => n + remaining(g, p), 0) }));
}
