// Host 안의 연결 구조를 왼쪽에서 오른쪽으로 그린다: NUMA Node → PCIe Root(Switch) → 장치.
// 선은 PCIe 링크이고, 속도가 떨어진 링크는 색과 함께 점선과 글자로도 표시한다.
import { Link } from "react-router";

export type TopoDevice = { name: string; kind: "gpu" | "nic" | "nvme"; link: string; degraded?: boolean; to?: string };
export type TopoNuma = { name: string; cpus: string; memory: string; roots: { name: string; devices: TopoDevice[] }[] };

const C = {
  line: "#9a9da3",
  border: "#c9cacc",
  soft: "#f6f7f9",
  text: "#151618",
  sub: "#565759",
  brand: "#1d80f8",
  brandBg: "#edf5fe",
  warn: "#eb861a",
  warnBg: "#fdf3e7",
};
const ROW = 30;
const X = { numa: 0, root: 196, dev: 392 };
const W = { numa: 150, root: 150, dev: 248 };
const kindLabel = { gpu: "GPU", nic: "NIC", nvme: "NVMe" } as const;

export function TopologyDiagram({ numas }: { numas: TopoNuma[] }) {
  let y = 0;
  const laid = numas.map((n) => {
    const top = y;
    const roots = n.roots.map((r) => {
      const start = y;
      const devices = r.devices.map((d) => ({ d, y: (y += ROW) - ROW }));
      y += 10;
      return { r, devices, mid: (start + y - 10) / 2 };
    });
    y += 14;
    return { n, roots, top, bottom: y - 24 };
  });
  const height = y - 24;
  const width = X.dev + W.dev;
  return (
    <div style={{ overflowX: "auto" }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="NUMA Node, PCIe Root, 장치의 연결 구조"
        style={{ display: "block", font: "12px/1 var(--font-sans)" }}
      >
        {laid.map(({ n, roots, top, bottom }) => (
          <g key={n.name}>
            <rect x={X.numa + 0.5} y={top + 0.5} width={W.numa} height={bottom - top - 1} rx={6} fill={C.soft} stroke={C.border} />
            <text x={X.numa + 12} y={top + 22} fontWeight={600} fontSize={13} fill={C.text}>
              {n.name}
            </text>
            <text x={X.numa + 12} y={top + 42} fill={C.sub}>{`CPU ${n.cpus}`}</text>
            <text x={X.numa + 12} y={top + 60} fill={C.sub}>{`메모리 ${n.memory}`}</text>
            {roots.map(({ r, devices, mid }) => (
              <g key={r.name}>
                <line x1={X.numa + W.numa} y1={mid} x2={X.root} y2={mid} stroke={C.line} strokeWidth={1.5} />
                <rect x={X.root + 0.5} y={mid - 19.5} width={W.root} height={39} rx={6} fill="#ffffff" stroke={C.border} />
                <text x={X.root + 12} y={mid - 3} fontWeight={600} fill={C.text}>
                  PCIe Switch
                </text>
                <text x={X.root + 12} y={mid + 12} fill={C.sub} fontFamily="var(--font-mono)" fontSize={11}>
                  {r.name}
                </text>
                {devices.map(({ d, y: dy }) => {
                  const cy = dy + ROW / 2;
                  const elbow = X.root + W.root + 22;
                  const box = (
                    <>
                      <rect
                        x={X.dev + 0.5}
                        y={dy + 3.5}
                        width={W.dev - 1}
                        height={ROW - 7}
                        rx={5}
                        fill={d.degraded ? C.warnBg : d.kind === "gpu" ? C.brandBg : "#ffffff"}
                        stroke={d.degraded ? C.warn : d.kind === "gpu" ? C.brand : C.border}
                      />
                      {d.degraded && <rect x={X.dev + 10} y={cy - 4} width={8} height={8} fill={C.warn} />}
                      <text x={X.dev + (d.degraded ? 24 : 12)} y={cy + 4} fontWeight={d.kind === "gpu" ? 600 : 400} fill={C.text}>
                        {d.name}
                      </text>
                      <text x={X.dev + W.dev - 12} y={cy + 4} textAnchor="end" fill={C.sub}>
                        {`${kindLabel[d.kind]} · ${d.link}${d.degraded ? " (저하)" : ""}`}
                      </text>
                    </>
                  );
                  return (
                    <g key={d.name}>
                      <path
                        d={`M${X.root + W.root} ${mid} H${elbow} V${cy} H${X.dev}`}
                        fill="none"
                        stroke={d.degraded ? C.warn : C.line}
                        strokeWidth={d.degraded ? 2 : 1.5}
                        strokeDasharray={d.degraded ? "5 3" : undefined}
                      />
                      {d.to ? <Link to={d.to}>{box}</Link> : box}
                    </g>
                  );
                })}
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
