// 대역 외(out-of-band) 수집 값의 목업: 스위치는 SNMP·LLDP, Host 하드웨어는 IPMI.
// 값은 mocks/infra 의 Rack·Host 에서 만들어 내서 다른 화면과 어긋나지 않게 한다.
import { hostOf, hostsIn, racks, type Health, type Host, type Rack, type RackDevice } from "./infra";

export type SwitchPort = { port: string; up: boolean; role: "host" | "storage" | "bmc" | "uplink"; neighbor?: string; neighborPort?: string };

export type SwitchInfo = {
  name: string;
  spec?: string;
  rack: Rack;
  device: RackDevice;
  model: string;
  firmware: string;
  totalPorts: number;
  /** LLDP 이웃이 있거나 업링크로 쓰는 포트. 나머지는 비어 있는 포트다. */
  ports: SwitchPort[];
  inGbps: number;
  outGbps: number;
  tempC: number;
  health: Health;
  issue?: string;
};

const models: [RegExp, string, number, string][] = [
  [/400G IB/, "NVIDIA QM9700", 32, "3.11.2016"],
  [/200G IB/, "NVIDIA QM8700", 40, "3.10.4206"],
  [/100G Eth/, "NVIDIA SN3700", 32, "5.8.0"],
  [/10G Eth/, "Arista 7050TX", 48, "4.30.5M"],
  [/1G/, "Dell S3248T", 48, "10.5.6.2"],
];

export function switchInfo(rack: Rack, device: RackDevice): SwitchInfo {
  const [name, spec] = device.label.split(" · ");
  const [, model, totalPorts, firmware] = models.find(([re]) => re.test(spec ?? "")) ?? [null, "미확인", 24, "-"];
  const mgmt = /^(1G)$/.test(spec ?? "");
  const ib = /IB/.test(spec ?? "");
  const hosts = hostsIn(rack.id);
  const ports: SwitchPort[] = [];
  const next = () => `${ib ? "IB" : "Eth"}1/${ports.length + 1}`;
  for (const h of hosts) {
    // OS 로 접속이 안 되는 Host 중 "연결 끊김"은 데이터 링크도 내려간 것으로 둔다.
    const linkDown = h.issue === "연결 끊김";
    if (mgmt) ports.push({ port: next(), up: true, role: "bmc", neighbor: h.name, neighborPort: "BMC" });
    else for (const n of [0, 1]) ports.push({ port: next(), up: !linkDown, role: "host", neighbor: h.name, neighborPort: ib ? `ib${n}` : `ens1f${n}` });
  }
  if (!ib)
    for (const d of rack.devices.filter((x) => x.kind === "storage"))
      ports.push({ port: next(), up: true, role: "storage", neighbor: d.label.split(" · ")[0], neighborPort: mgmt ? "mgmt" : "eth0" });
  // Rack 의 업링크 수는 이더넷 ToR 한 대의 값으로 본다. 나머지 스위치는 업링크 2개가 모두 올라와 있다.
  const firstEth = rack.devices.find((x) => x.kind === "switch" && /Eth/.test(x.label)) === device;
  const [upCount, upTotal] = firstEth ? rack.uplinks : [2, 2];
  for (let i = 0; i < upTotal; i++)
    ports.push({
      port: `${ib ? "IB" : "Eth"}1/${totalPorts - upTotal + i + 1}`,
      up: i < upCount,
      role: "uplink",
      neighbor: `spine-${rack.zone.replace(/존$/, "").toLowerCase()}-${(i % 2) + 1}`,
      neighborPort: `Eth1/${rack.id.replace(/\D/g, "") || "1"}`,
    });
  const down = ports.filter((p) => !p.up);
  const load = hosts.reduce((n, h) => n + (h.capacity ? h.allocated / h.capacity : 0), 0);
  const speed = Number(spec?.match(/\d+/)?.[0] ?? 1);
  const gbps = mgmt ? 0.1 : Math.round(load * speed * 0.18 * 10) / 10;
  return {
    name,
    spec,
    rack,
    device,
    model,
    firmware,
    totalPorts,
    ports,
    inGbps: gbps,
    outGbps: Math.round(gbps * 0.8 * 10) / 10,
    tempC: 38 + Math.round(load * 4) + (rack.inletC ? rack.inletC - 23 : 0),
    health: down.some((p) => p.role === "uplink") ? "warn" : down.length ? "warn" : "ok",
    issue: down.length ? `${down.map((p) => p.port).join(", ")} Down${down.some((p) => p.role === "uplink") ? " (업링크)" : ""}` : undefined,
  };
}

export const allSwitches = (inScope: (r: Rack) => boolean = () => true) =>
  racks.filter(inScope).flatMap((r) => r.devices.filter((d) => d.kind === "switch").map((d) => switchInfo(r, d)));

/** LLDP 로 본, 이 Host 가 연결된 스위치 포트. */
export function linksOf(hostName: string) {
  const host = hostOf(hostName);
  const rack = racks.find((r) => r.id === host?.rack);
  if (!rack) return [];
  return rack.devices
    .filter((d) => d.kind === "switch")
    .map((d) => switchInfo(rack, d))
    .flatMap((sw) => sw.ports.filter((p) => p.neighbor === hostName).map((p) => ({ sw, port: p })));
}

export type Ipmi = {
  power: "On" | "Off";
  inletC: number;
  cpuC: number;
  powerW: number;
  fans: { ok: number; total: number };
  psus: { ok: number; total: number };
  /** System Event Log 에 남은 미확인 이벤트. */
  sel: { severity: Health; text: string; at: string }[];
};

/** IPMI(BMC)로 읽은 Host 하드웨어 상태. OS 접속이 끊겨도 BMC 는 따로 응답한다. */
export function ipmiOf(host: Host): Ipmi {
  const rack = racks.find((r) => r.id === host.rack);
  const total = host.gpus >= 8 ? 10 : 6;
  const sel: Ipmi["sel"] = [];
  if (host.issue?.includes("PCIe")) sel.push({ severity: "warn", text: "PCIe Correctable Error · Slot 5", at: "12-21 14:02" });
  if (host.issue?.includes("Xid")) sel.push({ severity: "bad", text: "GPU 2 Critical Interrupt", at: "12-23 13:18" });
  if (host.issue === "연결 끊김") sel.push({ severity: "warn", text: "NIC Link Down · NIC 1", at: "12-23 09:41" });
  if (host.name === "gpu-node-12") sel.push({ severity: "warn", text: "Fan 7 회전수 낮음", at: "12-22 22:10" });
  return {
    power: "On",
    inletC: rack?.inletC ?? 24,
    cpuC: 52 + Math.round((host.capacity ? host.allocated / host.capacity : 0) * 22),
    powerW: host.powerW,
    fans: { ok: host.name === "gpu-node-12" ? total - 1 : total, total },
    psus: { ok: host.gpus >= 8 ? 4 : 2, total: host.gpus >= 8 ? 4 : 2 },
    sel,
  };
}
