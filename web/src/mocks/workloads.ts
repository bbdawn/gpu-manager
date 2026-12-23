import type { StatusKind } from "@/components";
import { migHosts } from "./mig";
import { devices } from "./passthrough";

export type Workload = {
  name: string;
  kind: "VM" | "Pod";
  project: string;
  owner: string;
  resource: string;
  host: string;
  gpu: string;
  util: number;
  memory: string;
  since: string;
  state: [StatusKind, string];
};

// 목업 데이터. 실제로는 OpenStack · Kubernetes 와 Host 의 mdev 매핑을 합쳐 서버가 내려준다.
const base: Workload[] = [
  {
    name: "train-vit-02",
    kind: "VM",
    project: "vision",
    owner: "kim.dh",
    resource: "MIG 2g.20gb",
    host: "gpu-node-01",
    gpu: "GPU 0",
    util: 91,
    memory: "18.2 / 20 GiB",
    since: "12일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "train-vit-03",
    kind: "VM",
    project: "vision",
    owner: "kim.dh",
    resource: "MIG 2g.20gb",
    host: "gpu-node-01",
    gpu: "GPU 0",
    util: 88,
    memory: "17.9 / 20 GiB",
    since: "12일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "infer-api-01",
    kind: "VM",
    project: "serving",
    owner: "park.sy",
    resource: "MIG 1g.10gb",
    host: "gpu-node-01",
    gpu: "GPU 0",
    util: 34,
    memory: "6.1 / 10 GiB",
    since: "48일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "train-llm-01",
    kind: "VM",
    project: "nlp",
    owner: "lee.jw",
    resource: "vGPU A100-10C",
    host: "gpu-node-03",
    gpu: "GPU 2",
    util: 0,
    memory: "확인 불가",
    since: "3일",
    state: ["bad", "ERROR · Xid 79"],
  },
  {
    name: "train-llm-02",
    kind: "VM",
    project: "nlp",
    owner: "lee.jw",
    resource: "vGPU A100-10C",
    host: "gpu-node-03",
    gpu: "GPU 2",
    util: 74,
    memory: "8.8 / 10 GiB",
    since: "3일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "infer-api-03",
    kind: "VM",
    project: "serving",
    owner: "park.sy",
    resource: "vGPU A100-5C",
    host: "gpu-node-03",
    gpu: "GPU 2",
    util: 38,
    memory: "3.1 / 5 GiB",
    since: "27일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "notebook-17",
    kind: "VM",
    project: "research",
    owner: "choi.mk",
    resource: "vGPU A100-5C",
    host: "gpu-node-03",
    gpu: "GPU 3",
    util: 0,
    memory: "0 / 5 GiB",
    since: "21일",
    state: ["warn", "유휴 9일"],
  },
  {
    name: "hpc-sim-01",
    kind: "VM",
    project: "hpc",
    owner: "jung.hs",
    resource: "Passthrough H200",
    host: "gpu-node-11",
    gpu: "GPU 0",
    util: 0,
    memory: "Host 미표시",
    since: "6일",
    state: ["ok", "ACTIVE"],
  },
  {
    name: "ml / trainer-7c9f",
    kind: "Pod",
    project: "ml",
    owner: "team-ml",
    resource: "nvidia.com/gpu × 4",
    host: "gpu-node-02",
    gpu: "GPU 0-3",
    util: 96,
    memory: "302 / 320 GiB",
    since: "9시간",
    state: ["ok", "Running"],
  },
  {
    name: "serving / triton-0",
    kind: "Pod",
    project: "serving",
    owner: "park.sy",
    resource: "nvidia.com/gpu × 1",
    host: "gpu-node-02",
    gpu: "GPU 4",
    util: 41,
    memory: "22 / 80 GiB",
    since: "17일",
    state: ["ok", "Running"],
  },
  {
    name: "batch-eval-04",
    kind: "VM",
    project: "nlp",
    owner: "lee.jw",
    resource: "MIG 1g.10gb",
    host: "gpu-node-01",
    gpu: "GPU 5",
    util: 2,
    memory: "0.4 / 10 GiB",
    since: "30일",
    state: ["warn", "유휴 14일"],
  },
];

const project = (name: string) =>
  ({ train: "nlp", infer: "serving", notebook: "research", batch: "nlp", hpc: "hpc", render: "media", dr: "dr" })[name.split("-")[0]] ?? "기타";
const derived = (name: string, resource: string, host: string, gpu: string, hidden: boolean): Workload => ({
  name,
  kind: "VM",
  project: project(name),
  owner: "-",
  resource,
  host,
  gpu,
  util: hidden ? 0 : 20 + ((name.length * 17 + name.charCodeAt(name.length - 1) * 7) % 70),
  memory: hidden ? "Host 미표시" : "수집 중",
  since: `${1 + (name.charCodeAt(name.length - 1) % 30)}일`,
  state: ["ok", "ACTIVE"],
});

/**
 * Workload 목록. 예시 목록에, MIG · Passthrough 매핑에 나오는 VM 을 합친다.
 * 같은 이름이면 매핑 쪽의 Host · GPU · 자원이 맞는 값이다. 실제로는 서버가 이 결합을 한다.
 */
export function allWorkloads(): Workload[] {
  const byName = new Map(base.map((w) => [w.name, w]));
  const put = (name: string, resource: string, host: string, gpu: string, hidden = false) =>
    byName.set(name, { ...(byName.get(name) ?? derived(name, resource, host, gpu, hidden)), resource, host, gpu });
  for (const [host, gpus] of Object.entries(migHosts)) gpus.forEach((g, i) => g.instances.forEach((x) => x.vm && put(x.vm, x.profile, host, `GPU ${i}`)));
  const pt = new Map<string, { host: string; gpus: number[]; model: string }>();
  for (const d of devices) {
    if (!d.vm) continue;
    const e = pt.get(d.vm) ?? { host: d.host, gpus: [], model: d.model.split(" ")[0] };
    e.gpus.push(Number(d.gpu.replace("GPU ", "")));
    pt.set(d.vm, e);
  }
  for (const [vm, e] of pt)
    put(
      vm,
      `Passthrough ${e.model}${e.gpus.length > 1 ? ` × ${e.gpus.length}` : ""}`,
      e.host,
      e.gpus.length > 1 ? `GPU ${Math.min(...e.gpus)}-${Math.max(...e.gpus)}` : `GPU ${e.gpus[0]}`,
      true,
    );
  return [...byName.values()];
}

export const projects: [string, number, number][] = [
  ["vision", 2, 90],
  ["nlp", 2, 1],
  ["serving", 2, 38],
  ["ml", 1, 96],
  ["research", 1, 0],
  ["hpc", 1, 0],
];
