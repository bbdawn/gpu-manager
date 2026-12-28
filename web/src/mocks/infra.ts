import { useSyncExternalStore } from "react";

// 데이터센터 → 구역 → Rack → Host 계층의 목업 데이터.
// Rack 의 전력·온도·스위치 정보는 BMC, PDU, 스위치 연동이 있어야 실제로 채울 수 있다.

export type Health = "ok" | "warn" | "bad";

export type RackDevice = { u: number; size: number; label: string; kind: "switch" | "gpu" | "storage" | "pdu" | "etc"; host?: string; note?: string };

export type Rack = {
  id: string;
  datacenter: string;
  zone: string;
  powerKw: number;
  powerCapKw: number;
  inletC: number;
  exhaustC: number;
  uplinks: [number, number];
  health: Health;
  note?: string;
  /** Rack 높이(U). 지정하지 않으면 42U. */
  units?: number;
  devices: RackDevice[];
};

export type Host = {
  name: string;
  rack: string;
  u: number;
  model: string;
  gpuModel: string;
  gpus: number;
  allocated: number;
  capacity: number;
  os: string;
  kernel: string;
  driver: string;
  agent: string | null;
  agentState: "connected" | "slow" | "none" | "down";
  powerW: number;
  health: Health;
  issue?: string;
};

export type Datacenter = { id: string; name: string; location: string; zones: string[] };

export let datacenters: Datacenter[] = [
  { id: "pangyo", name: "판교", location: "경기 성남", zones: ["A존", "B존"] },
  { id: "daejeon", name: "대전 DR", location: "대전 유성", zones: ["DR존"] },
  { id: "lab", name: "연구실", location: "서울 본사 7층", zones: ["Lab"] },
];

const tor = (u: number, label: string): RackDevice => ({ u, size: 1, label, kind: "switch" });
const stor = (u: number, label: string, note: string): RackDevice => ({ u, size: 2, label, kind: "storage", note });
const pdu = (u: number, label: string): RackDevice => ({ u, size: 1, label, kind: "pdu" });
const gpu = (u: number, host: string, model: string, note?: string): RackDevice => ({ u, size: 4, label: host, kind: "gpu", host, note: note ?? model });

export let racks: Rack[] = [
  {
    id: "R11",
    datacenter: "pangyo",
    zone: "A존",
    powerKw: 18.4,
    powerCapKw: 24,
    inletC: 24,
    exhaustC: 38,
    uplinks: [4, 4],
    health: "warn",
    note: "gpu-node-01 GPU 5 PCIe Link 저하",
    devices: [
      tor(42, "tor-a11-1 · 200G IB"),
      tor(41, "tor-a11-2 · 100G Eth"),
      tor(40, "mgmt-a11 · 1G"),
      gpu(30, "gpu-node-01", "H100 × 8", "H100 × 8 · PCIe 저하"),
      gpu(24, "gpu-node-02", "H100 × 8"),
      stor(18, "stor-a11", "NVMe 24베이 · 184 TB"),
      pdu(2, "PDU-A · 12 kW"),
      pdu(1, "PDU-B · 12 kW"),
    ],
  },
  {
    id: "R12",
    datacenter: "pangyo",
    zone: "A존",
    powerKw: 6.1,
    powerCapKw: 24,
    inletC: 23,
    exhaustC: 33,
    uplinks: [4, 4],
    health: "bad",
    note: "gpu-node-03 GPU 2 Xid 79",
    devices: [
      tor(42, "tor-a12-1 · 100G Eth"),
      tor(41, "mgmt-a12 · 1G"),
      gpu(30, "gpu-node-03", "A100 × 4", "A100 × 4 · Xid 79"),
      stor(20, "stor-a12", "NVMe JBOF · 24베이"),
      pdu(2, "PDU-A · 12 kW"),
      pdu(1, "PDU-B · 12 kW"),
    ],
  },
  {
    id: "R21",
    datacenter: "pangyo",
    zone: "B존",
    powerKw: 20.9,
    powerCapKw: 24,
    inletC: 27,
    exhaustC: 43,
    uplinks: [3, 4],
    health: "warn",
    note: "전력 87%, 업링크 1개 Down",
    devices: [
      tor(42, "tor-b21-1 · 400G IB"),
      tor(41, "tor-b21-2 · 100G Eth"),
      tor(40, "mgmt-b21 · 1G"),
      gpu(30, "gpu-node-11", "H200 × 8"),
      gpu(24, "gpu-node-12", "H200 × 8", "H200 × 8 · Driver Drift"),
      stor(18, "stor-b21", "NVMe 24베이 · 368 TB"),
      pdu(2, "PDU-A · 12 kW"),
      pdu(1, "PDU-B · 12 kW"),
    ],
  },
  {
    id: "D01",
    datacenter: "daejeon",
    zone: "DR존",
    powerKw: 9.8,
    powerCapKw: 20,
    inletC: 22,
    exhaustC: 34,
    uplinks: [2, 2],
    health: "bad",
    note: "gpu-node-22 인증 실패",
    devices: [
      tor(42, "tor-d01-1 · 100G Eth"),
      tor(41, "mgmt-d01 · 1G"),
      gpu(30, "gpu-node-21", "A100 × 8", "A100 × 8 · Orphan mdev"),
      gpu(24, "gpu-node-22", "A100 × 8", "A100 × 8 · 인증 실패"),
      stor(18, "stor-d01", "SAS 12베이 · 96 TB"),
      pdu(2, "PDU-A · 10 kW"),
      pdu(1, "PDU-B · 10 kW"),
    ],
  },
  {
    id: "L01",
    datacenter: "lab",
    zone: "Lab",
    powerKw: 0.4,
    powerCapKw: 6,
    inletC: 25,
    exhaustC: 27,
    uplinks: [1, 1],
    health: "bad",
    note: "gpu-lab-01 연결 끊김",
    devices: [
      tor(24, "sw-lab-1 · 10G Eth"),
      { u: 10, size: 2, label: "gpu-lab-01", kind: "gpu", host: "gpu-lab-01", note: "A30 × 2 · 연결 끊김" },
      pdu(1, "PDU · 6 kW"),
    ],
  },
];

const os = "Ubuntu 22.04.4";
export let hosts: Host[] = [
  {
    name: "gpu-node-01",
    rack: "R11",
    u: 30,
    model: "XE9680",
    gpuModel: "H100 80GB",
    gpus: 8,
    allocated: 34,
    capacity: 56,
    os,
    kernel: "5.15.0-113",
    driver: "550.90.07",
    agent: "0.4.2",
    agentState: "connected",
    powerW: 9200,
    health: "warn",
    issue: "GPU 5 PCIe Link 저하",
  },
  {
    name: "gpu-node-02",
    rack: "R11",
    u: 24,
    model: "XE9680",
    gpuModel: "H100 80GB",
    gpus: 8,
    allocated: 40,
    capacity: 44,
    os,
    kernel: "5.15.0-113",
    driver: "550.90.07",
    agent: "0.4.2",
    agentState: "connected",
    powerW: 9200,
    health: "ok",
  },
  {
    name: "gpu-node-03",
    rack: "R12",
    u: 30,
    model: "R750xa",
    gpuModel: "A100 40GB",
    gpus: 4,
    allocated: 12,
    capacity: 16,
    os,
    kernel: "5.15.0-113",
    driver: "550.90.07",
    agent: null,
    agentState: "none",
    powerW: 2900,
    health: "bad",
    issue: "GPU 2 Xid 79",
  },
  {
    name: "gpu-node-11",
    rack: "R21",
    u: 30,
    model: "XE9680",
    gpuModel: "H200 141GB",
    gpus: 8,
    allocated: 6,
    capacity: 8,
    os,
    kernel: "6.5.0-41",
    driver: "550.90.07",
    agent: "0.4.2",
    agentState: "connected",
    powerW: 10600,
    health: "ok",
  },
  {
    name: "gpu-node-12",
    rack: "R21",
    u: 24,
    model: "XE9680",
    gpuModel: "H200 141GB",
    gpus: 8,
    allocated: 6,
    capacity: 8,
    os,
    kernel: "6.5.0-41",
    driver: "550.54.15",
    agent: "0.4.1",
    agentState: "slow",
    powerW: 10300,
    health: "warn",
    issue: "Driver Drift, Agent 응답 지연",
  },
  {
    name: "gpu-node-21",
    rack: "D01",
    u: 30,
    model: "R750xa",
    gpuModel: "A100 40GB",
    gpus: 8,
    allocated: 33,
    capacity: 56,
    os,
    kernel: "5.15.0-113",
    driver: "550.90.07",
    agent: null,
    agentState: "none",
    powerW: 4900,
    health: "warn",
    issue: "Orphan mdev 3건",
  },
  {
    name: "gpu-node-22",
    rack: "D01",
    u: 24,
    model: "R750xa",
    gpuModel: "A100 40GB",
    gpus: 8,
    allocated: 33,
    capacity: 56,
    os,
    kernel: "5.15.0-113",
    driver: "550.90.07",
    agent: null,
    agentState: "down",
    powerW: 4900,
    health: "bad",
    issue: "SSH 인증 실패",
  },
  {
    name: "gpu-lab-01",
    rack: "L01",
    u: 10,
    model: "R740",
    gpuModel: "A30 24GB",
    gpus: 2,
    allocated: 3,
    capacity: 8,
    os: "Ubuntu 20.04.6",
    kernel: "5.4.0-190",
    driver: "535.183.01",
    agent: null,
    agentState: "down",
    powerW: 400,
    health: "bad",
    issue: "연결 끊김",
  },
];

export const rackOf = (id: string) => racks.find((r) => r.id === id);
export const hostOf = (name: string) => hosts.find((h) => h.name === name);
export const datacenterOf = (id: string) => datacenters.find((d) => d.id === id);
export const hostsIn = (rackId: string) => hosts.filter((h) => h.rack === rackId);

export type TrailItem = { label: string; to?: string };

/** 데이터센터부터 해당 단위까지의 경로. 상세 화면 상단에 표시한다. */
export function trailTo(target: { rack?: string; host?: string; gpu?: string }): TrailItem[] {
  const host = target.host ? hostOf(target.host) : undefined;
  const rack = rackOf(target.rack ?? host?.rack ?? "");
  const dc = rack ? datacenterOf(rack.datacenter) : undefined;
  const items: TrailItem[] = [];
  if (dc && rack) {
    items.push({ label: dc.name, to: "/datacenter" }, { label: rack.zone, to: "/datacenter" }, { label: `Rack ${rack.id}`, to: `/racks/${rack.id}` });
  }
  if (target.host) items.push({ label: target.host, to: `/hosts/${target.host}` });
  if (target.gpu) items.push({ label: target.gpu });
  return items;
}

// ---- 직접 등록하는 값의 생성·수정. 목업이라 메모리에만 반영되고 새로 고치면 처음 값으로 돌아간다.
// 실제로는 서버 API(POST/PUT)를 호출하고 목록을 다시 받아 온다.

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};

/** 이 훅을 부른 화면은 등록·수정이 일어나면 다시 그려진다. */
export function useInfra() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

export const unitsOf = (rack: Rack) => rack.units ?? 42;

export type DatacenterInput = { name: string; location: string; zones: string[] };

/** 데이터센터를 등록하거나 수정한다. 문제가 있으면 사유를 돌려준다. */
/** renames: 이름을 바꾼 구역(이전 이름 → 새 이름). 그 구역의 Rack 도 함께 옮긴다. */
export function saveDatacenter(id: string | null, input: DatacenterInput, renames: Record<string, string> = {}): string | null {
  if (!input.name) return "이름을 입력해 주세요.";
  if (!input.zones.length) return "구역을 하나 이상 추가해 주세요.";
  if (new Set(input.zones).size !== input.zones.length) return "구역 이름이 중복됩니다.";
  if (datacenters.some((d) => d.id !== id && d.name === input.name)) return `${input.name} 데이터센터가 이미 있습니다.`;
  if (id) {
    const moved = (r: Rack) => renames[r.zone] ?? r.zone;
    const inUse = racks.filter((r) => r.datacenter === id && !input.zones.includes(moved(r)));
    if (inUse.length) return `${inUse[0].zone}에는 Rack ${inUse.map((r) => r.id).join(", ")}이(가) 있어 구역을 지울 수 없습니다.`;
    racks = racks.map((r) => (r.datacenter === id ? { ...r, zone: moved(r) } : r));
    datacenters = datacenters.map((d) => (d.id === id ? { ...d, ...input } : d));
  } else {
    datacenters = [...datacenters, { id: `dc-${Date.now().toString(36)}`, ...input }];
  }
  changed();
  return null;
}

export type RackInput = { id: string; datacenter: string; zone: string; powerCapKw: number; units: number };

/** Rack 을 등록하거나 수정한다. 이름(ID)은 등록 후 바꿀 수 없다. */
export function saveRack(id: string | null, input: RackInput): string | null {
  if (!input.id) return "Rack 이름을 입력해 주세요.";
  if (!datacenterOf(input.datacenter)?.zones.includes(input.zone)) return "데이터센터와 구역을 선택해 주세요.";
  if (!(input.powerCapKw > 0)) return "전력 용량은 0보다 커야 합니다.";
  if (id) {
    const rack = rackOf(id)!;
    const top = Math.max(0, ...rack.devices.map((d) => d.u + d.size - 1));
    if (input.units < top) return `U${top}에 장비가 있어 높이를 ${input.units}U로 줄일 수 없습니다.`;
    racks = racks.map((r) => (r.id === id ? { ...r, datacenter: input.datacenter, zone: input.zone, powerCapKw: input.powerCapKw, units: input.units } : r));
  } else {
    if (rackOf(input.id)) return `Rack ${input.id}이(가) 이미 있습니다.`;
    racks = [...racks, { ...input, powerKw: 0, inletC: 0, exhaustC: 0, uplinks: [0, 0], health: "ok", note: "전력 · 온도 수집 전", devices: [] }];
  }
  changed();
  return null;
}

function fits(rack: Rack, u: number, size: number, except?: string): string | null {
  if (!Number.isInteger(u) || u < 1 || u + size - 1 > unitsOf(rack)) return `U 위치는 1부터 ${unitsOf(rack) - size + 1} 사이여야 합니다.`;
  const hit = rack.devices.find((d) => (except === undefined || d.host !== except) && u <= d.u + d.size - 1 && d.u <= u + size - 1);
  return hit ? `U${hit.u}${hit.size > 1 ? `-${hit.u + hit.size - 1}` : ""}에 ${hit.label}이(가) 있습니다.` : null;
}

/** Host 를 Rack 의 지정한 U 위치로 옮긴다. */
export function placeHost(name: string, rackId: string, u: number): string | null {
  const host = hostOf(name);
  const target = rackOf(rackId);
  if (!host || !target) return "Rack을 선택해 주세요.";
  const current = rackOf(host.rack)?.devices.find((d) => d.host === name);
  const device: RackDevice = { ...(current ?? { size: 4, label: name, kind: "gpu", host: name, note: `${host.gpuModel.split(" ")[0]} × ${host.gpus}` }), u };
  const error = fits(target, u, device.size, name);
  if (error) return error;
  racks = racks.map((r) => {
    const devices = r.devices.filter((d) => d.host !== name);
    return r.id === rackId ? { ...r, devices: [...devices, device] } : { ...r, devices };
  });
  hosts = hosts.map((h) => (h.name === name ? { ...h, rack: rackId, u } : h));
  changed();
  return null;
}

/** 접속 정보로 등록한 새 Host. 위치는 비워 두고, 나머지 값은 첫 수집으로 채워진 것으로 본다. */
export function addHost(name: string, agent: boolean): string | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return "노드 이름은 영문 소문자, 숫자, 하이픈으로 적어 주세요.";
  if (hostOf(name)) return `${name}은(는) 이미 등록된 Host입니다.`;
  hosts = [
    ...hosts,
    {
      name,
      rack: "",
      u: 0,
      model: "XE9680",
      gpuModel: "A100 40GB",
      gpus: 8,
      allocated: 0,
      capacity: 56,
      os: "Ubuntu 22.04.4",
      kernel: "5.15.0-113",
      driver: "550.90.07",
      agent: agent ? "0.4.2" : null,
      agentState: agent ? "connected" : "none",
      powerW: 1800,
      health: "ok",
    },
  ];
  changed();
  return null;
}

/** 스위치, PDU 같은 Host 가 아닌 장비를 Rack 에 추가한다. */
export function addDevice(rackId: string, device: RackDevice): string | null {
  const rack = rackOf(rackId);
  if (!rack) return "Rack을 찾을 수 없습니다.";
  if (!device.label) return "장비 이름을 입력해 주세요.";
  const error = fits(rack, device.u, device.size);
  if (error) return error;
  racks = racks.map((r) => (r.id === rackId ? { ...r, devices: [...r.devices, device] } : r));
  changed();
  return null;
}
