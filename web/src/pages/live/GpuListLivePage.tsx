// 실제 서버(gpu-server)에 연결된 GPU 목록. TUI 의 "GPU 목록 (NVML)"을 여러 노드로 넓힌 것이다. 목업은 pages/GpuListPage.tsx 다.
import { Bar, DataTable, Dim, L, Num, Panel, Status, Tag, Tiles, Toolbar } from "@/components";
import { InventoryPage, pciKey, type Collected } from "./shared";

const gib = (bytes: number) => `${(bytes / 2 ** 30).toFixed(bytes >= 10 * 2 ** 30 ? 0 : 1)} GiB`;
const dash = <Dim>-</Dim>;

type Row = {
  node: string;
  index?: number;
  model: string;
  pci: string;
  use: "MIG" | "전체 GPU" | "Passthrough" | "미바인딩" | "다른 드라이버";
  gpu?: Collected["report"]["gpus"][number];
};

/** NVML 에 보이는 GPU 와, sysfs 에만 보이는 GPU(vfio-pci 등)를 한 목록으로 합친다. */
function rowsOf({ node, report }: Collected): Row[] {
  const seen = new Set(report.gpus.map((g) => pciKey(g.pciBusId)));
  const fromNvml: Row[] = report.gpus.map((g) => ({
    node: node.name,
    index: g.index,
    model: g.name,
    pci: pciKey(g.pciBusId),
    use: g.migEnabled ? "MIG" : "전체 GPU",
    gpu: g,
  }));
  const pciOnly: Row[] = report.pciDevices
    .filter((d) => !seen.has(pciKey(d.address)))
    .map((d) => ({
      node: node.name,
      model: `${d.vendorId}:${d.productId}`,
      pci: pciKey(d.address),
      use: d.driver === "vfio-pci" ? "Passthrough" : d.driver ? "다른 드라이버" : "미바인딩",
    }));
  return [...fromNvml, ...pciOnly];
}

const useTag = (use: Row["use"]) =>
  use === "미바인딩" ? <Status kind="warn">미바인딩</Status> : <Tag kind={use === "MIG" ? "blue" : use === "Passthrough" ? "green" : "gray"}>{use}</Tag>;

export default function GpuListLivePage() {
  return (
    <InventoryPage title="GPU 목록">
      {(items) => {
        const rows = items.flatMap(rowsOf);
        const count = (f: (r: Row) => boolean) => String(rows.filter(f).length);
        const hottest = Math.max(-1, ...rows.map((r) => r.gpu?.temperatureC ?? -1));
        return (
          <>
            <Tiles
              items={[
                { label: "물리 GPU", value: String(rows.length) },
                { label: "전체 GPU로 사용", value: count((r) => r.use === "전체 GPU") },
                { label: "MIG 켜짐", value: count((r) => r.use === "MIG") },
                { label: "Passthrough (vfio-pci)", value: count((r) => r.use === "Passthrough") },
                { label: "미바인딩", value: count((r) => r.use === "미바인딩"), kind: rows.some((r) => r.use === "미바인딩") ? "warn" : undefined },
                { label: "최고 온도", value: hottest < 0 ? "-" : `${hottest}°C`, kind: hottest >= 85 ? "bad" : undefined },
              ]}
            />
            <Panel label="GPU 목록">
              <Toolbar
                placeholder="Host, 모델 또는 PCI 주소를 입력해 주세요."
                chips={["전체", "전체 GPU", "MIG", "Passthrough", "미바인딩"]}
                match={{ "전체 GPU": (r) => r.text.includes("전체 GPU"), MIG: (r) => /MIG/.test(r.text) }}
              />
              <DataTable
                minWidth={1040}
                pageSize={20}
                columns={[
                  { name: "Host", weight: 13 },
                  { name: "GPU", weight: 5, align: "right" },
                  { name: "모델", weight: 22 },
                  { name: "사용 방식", weight: 11 },
                  { name: "메모리", weight: 17 },
                  { name: "사용률", weight: 7, align: "right" },
                  { name: "온도", weight: 7, align: "right" },
                  { name: "전력", weight: 7, align: "right" },
                  { name: "PCI 주소", weight: 11 },
                ]}
                rows={rows.map((r) => [
                  <L to={`/nodes/${encodeURIComponent(r.node)}`}>{r.node}</L>,
                  r.index === undefined ? dash : <Num>{String(r.index)}</Num>,
                  r.model,
                  useTag(r.use),
                  r.gpu ? (
                    <Bar
                      value={r.gpu.memTotalBytes ? Math.round((r.gpu.memUsedBytes / r.gpu.memTotalBytes) * 100) : 0}
                      label={`${gib(r.gpu.memUsedBytes)} / ${gib(r.gpu.memTotalBytes)}`}
                    />
                  ) : (
                    dash
                  ),
                  r.gpu?.utilizationPct === undefined ? dash : <Num>{`${r.gpu.utilizationPct}%`}</Num>,
                  r.gpu?.temperatureC === undefined ? dash : <Num>{`${r.gpu.temperatureC}°C`}</Num>,
                  r.gpu?.powerWatts === undefined ? dash : <Num>{`${Math.round(r.gpu.powerWatts)} W`}</Num>,
                  r.pci || dash,
                ])}
              />
            </Panel>
          </>
        );
      }}
    </InventoryPage>
  );
}
