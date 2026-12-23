// GPU 카드 목업. Host 목업에서 카드별 값을 만든다. 실제로는 NVML 이 이 자리를 맡는다.
import { hosts } from "./infra";

const bus = ["18", "3b", "5e", "86", "af", "9a", "c9", "e3"];

export type GpuCard = {
  host: string;
  index: number;
  model: string;
  /** 메모리 용량(GiB). */
  cap: number;
  bus: string;
  uuid: string;
  mode: "MIG" | "vGPU" | "Passthrough";
  /** Host 에서 상태를 볼 수 없는 카드: 연결이 끊겼거나 VM 에 통째로 넘어간 경우. */
  hidden: "down" | "passthrough" | null;
  util: number;
  memPct: number;
  temp: number;
  power: number;
  alloc: string;
  issue: ["warn" | "bad", string] | null;
};

const hex = (n: number, len: number) => ((n * 2654435761) >>> 0).toString(16).padStart(8, "0").repeat(2).slice(0, len);

export function gpuCard(hostName: string, index: number): GpuCard | undefined {
  const hi = hosts.findIndex((h) => h.name === hostName);
  const h = hosts[hi];
  if (!h || index < 0 || index >= h.gpus) return undefined;
  const model = h.gpuModel.split(" ")[0];
  const mode = model === "H200" ? "Passthrough" : h.name === "gpu-node-03" ? "vGPU" : "MIG";
  const xid = h.name === "gpu-node-03" && index === 2;
  const util = xid ? 87 : (hi * 37 + index * 23 + 11) % 97;
  const used = (hi + index * 3) % 8;
  const seed = hi * 16 + index + 1;
  return {
    host: h.name,
    index,
    model: h.gpuModel,
    cap: parseInt(h.gpuModel.split(" ")[1]),
    bus: `0000:${bus[index]}:00.0`,
    uuid: `GPU-${hex(seed, 8)}-${hex(seed + 7, 4)}-4${hex(seed + 3, 3)}-9${hex(seed + 5, 3)}-${hex(seed + 11, 12)}`,
    mode,
    hidden: h.agentState === "down" ? "down" : mode === "Passthrough" ? "passthrough" : null,
    util,
    memPct: xid ? 78 : Math.min(util + 9, 100),
    temp: xid ? 78 : 52 + Math.round(util / 4),
    power: xid ? 286 : 90 + util * 3,
    alloc: mode === "MIG" ? `${Math.min(used, 7)} / 7 슬라이스` : mode === "vGPU" ? `${Math.min(used, 4)} / 4 vGPU` : used % 4 ? "VM 1대" : "미할당",
    issue: h.name === "gpu-node-01" && index === 5 ? ["warn", "PCIe Link 저하"] : xid ? ["bad", "Xid 79"] : null,
  };
}

export const allGpus = (): GpuCard[] => hosts.flatMap((h) => Array.from({ length: h.gpus }, (_, i) => gpuCard(h.name, i)!));

/** GPU 상세 주소. gpu 는 번호이거나 "GPU 2", "GPU 0-3" 같은 표시 글자다(범위면 첫 카드). */
export function gpuPath(host: string, gpu: number | string): string {
  const index = typeof gpu === "number" ? gpu : parseInt(gpu.replace(/[^0-9]*/, "")) || 0;
  return `/gpus/${host}-${index}`;
}

/** "/gpus/gpu-node-03-2" 의 끝부분을 Host 와 번호로 나눈다. */
export function parseGpuId(id: string): { host: string; index: number } {
  const at = id.lastIndexOf("-");
  return { host: id.slice(0, at), index: Number(id.slice(at + 1)) };
}
