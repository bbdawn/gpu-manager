// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Button, DataTable, Dim, Grid, KV, L, Mono, Note, Num, Page, Panel, Spark, Split, Status, Tab, TabPanel, Tiles, HBars } from "@/components";
import { useParams } from "react-router";
import { gpuCard, parseGpuId } from "@/mocks/gpus";
import { hostOf, trailTo } from "@/mocks/infra";
import { allWorkloads } from "@/mocks/workloads";

// 예시 이력 곡선을 카드의 현재 값에 맞춰 늘이거나 줄인다.
const fit = (values: number[], last: number) => values.map((v) => Math.round(((v * last) / values[values.length - 1]) * 10) / 10);

export default function GpuDetailPage() {
  const { gpuId = "" } = useParams();
  const { host, index } = parseGpuId(gpuId);
  const card = gpuCard(host, index);
  if (!card) {
    return (
      <Page title="GPU를 찾을 수 없음" crumb={{ to: "/gpus", label: "GPU 목록" }}>
        <Note kind="red">{`${gpuId}에 해당하는 GPU가 없습니다. GPU 목록에서 다시 골라 주세요.`}</Note>
      </Page>
    );
  }
  const name = `${host} / GPU ${index}`;
  // 진단 리포트와 프로세스·매핑 예시는 Xid 가 난 카드 한 장에만 준비돼 있다.
  const xid = card.issue?.[1] === "Xid 79";
  const used = Math.round(card.memPct * card.cap) / 100;
  const hidden = card.hidden ? (card.hidden === "down" ? "확인 불가" : "VM에서 수집") : null;
  const mine = allWorkloads().filter(
    (w) =>
      w.host === host &&
      new RegExp(`GPU (${index}$|\\d+-\\d+)`).test(w.gpu) &&
      (!w.gpu.includes("-") || (index >= Number(w.gpu.match(/(\d+)-/)![1]) && index <= Number(w.gpu.match(/-(\d+)/)![1]))),
  );
  return (
    <Page
      title={name}
      trail={trailTo({ host, gpu: `GPU ${index}` })}
      actions={
        <>
          {xid && (
            <Button icon="description" to="/diagnostics">
              진단 리포트
            </Button>
          )}
          <Button to={`/maintenance?job=${encodeURIComponent("GPU Reset")}&target=${encodeURIComponent(name)}`} danger>
            GPU Reset 요청
          </Button>
        </>
      }
    >
      <Tiles
        minWidth={180}
        items={[
          { label: "사용률", value: hidden ?? `${card.util}%` },
          { label: "메모리", value: hidden ?? `${used} / ${card.cap} GiB` },
          { label: "온도", value: hidden ?? `${card.temp}℃`, kind: !hidden && card.temp >= 75 ? "warn" : undefined, sub: "임계치 85℃" },
          { label: "전력", value: hidden ?? `${card.power} W`, sub: "제한 400 W" },
          xid
            ? { label: "Health Score", value: "42", kind: "bad", sub: "Xid 79 · 2026-12-23 09:14:52" }
            : {
                label: "Health Score",
                value: hidden ? "-" : card.issue ? "71" : "96",
                kind: card.issue ? "warn" : "ok",
                sub: card.issue?.[1] ?? "최근 오류 없음",
              },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="장치 정보">
              <KV
                items={[
                  ["모델", `NVIDIA ${card.model}`],
                  [
                    "UUID",
                    <>
                      <Mono>{card.uuid}</Mono>
                    </>,
                  ],
                  [
                    "PCI Bus ID",
                    <>
                      <Mono>{card.bus}</Mono>
                    </>,
                  ],
                  [
                    "Vendor : Product",
                    <>
                      <Mono>10de:20b0</Mono>
                    </>,
                  ],
                  [
                    "시리얼",
                    <>
                      <Mono>1320000000000</Mono>
                    </>,
                  ],
                  ["드라이버", hostOf(host)?.driver ?? "-"],
                  ["VBIOS", "92.00.45.00.03"],
                  ["메모리 용량", `${(card.cap * 1024).toLocaleString()} MiB`],
                  ["모드", card.mode === "vGPU" ? "vGPU (Time-slicing)" : card.mode],
                ]}
              />
            </Panel>
            <Panel title="연결 구조">
              <KV
                items={[
                  ["NUMA Node", "1"],
                  ["PCIe Link", card.issue?.[1] === "PCIe Link 저하" ? "Gen3 x8 (최대 Gen5 x16)" : "Gen4 x16 (최대 Gen4 x16)"],
                  ["NVLink", "6 / 6 활성"],
                  ["인접 NIC", "mlx5_1 (같은 NUMA)"],
                  ["CPU Affinity", "48-95, 144-191"],
                ]}
              />
              <L to={`/hosts/${host}/topology`} icon="arrow_forward">
                Host 토폴로지
              </L>
            </Panel>
          </>
        }
      >
        <Panel
          title="상태 이력"
          actions={
            <>
              <Button>24시간</Button>
              <Button>7일</Button>
              <Button>30일</Button>
            </>
          }
        >
          <Grid minWidth={300}>
            <Spark
              label="사용률"
              unit="%"
              values={fit([42, 48, 55, 51, 60, 66, 71, 64, 58, 62, 70, 78, 83, 80, 76, 81, 88, 91, 86, 84, 89, 92, 85, 87], card.util)}
            />
            <Spark
              label="메모리 사용량"
              unit=" GiB"
              values={fit(
                [
                  18.0, 18.2, 19.5, 19.5, 21.0, 22.4, 24.0, 24.0, 23.1, 24.6, 26.0, 27.8, 28.4, 28.4, 28.0, 29.2, 30.5, 31.0, 30.8, 30.8, 31.2, 31.2, 31.2,
                  31.2,
                ],
                used,
              )}
            />
            <Spark
              label="온도"
              unit="℃"
              tone="warn"
              values={fit([58, 59, 61, 60, 63, 65, 67, 66, 64, 65, 68, 71, 73, 72, 71, 73, 76, 78, 76, 75, 77, 79, 77, 78], card.temp)}
            />
            <Spark
              label="전력"
              unit=" W"
              tone="ok"
              values={fit([150, 162, 181, 170, 198, 214, 230, 221, 205, 212, 236, 255, 268, 262, 251, 263, 279, 291, 280, 274, 284, 292, 281, 286], card.power)}
            />
          </Grid>
        </Panel>
        <TabPanel>
          <Tab label="GPU 프로세스">
            {!xid &&
              (() => {
                const used = mine.map((w) => ({ w, gib: parseFloat(w.memory) })).filter((x) => !Number.isNaN(x.gib));
                const sum = used.reduce((n, x) => n + x.gib, 0);
                return used.length ? (
                  <HBars
                    label="프로세스별 GPU 메모리"
                    max={card.cap}
                    items={[
                      ...used.map((x) => ({ label: x.w.name, value: x.gib, text: `${x.gib} GiB` })),
                      { label: "여유", value: Math.max(card.cap - sum, 0), text: `${Math.max(card.cap - sum, 0).toFixed(1)} / ${card.cap} GiB`, rest: true },
                    ]}
                  />
                ) : null;
              })()}
            <DataTable
              minWidth={600}
              columns={[
                { name: "PID", weight: 12, align: "right" },
                { name: "프로세스", weight: 34 },
                { name: "유형", weight: 14 },
                { name: "GPU 메모리", weight: 18, align: "right" },
                { name: "연결 VM", weight: 22 },
              ]}
              rows={
                !xid
                  ? mine.map((w, n) => [
                      <Num>{41800 + index * 97 + n * 31}</Num>,
                      <Mono>{w.kind === "VM" ? "qemu-system-x86_64" : "python"}</Mono>,
                      w.kind,
                      w.memory.split(" / ")[0] + (w.memory.includes("/") ? " GiB" : ""),
                      w.name,
                    ])
                  : [
                      [
                        <>
                          <Num>41822</Num>
                        </>,
                        <>
                          <Mono>nvidia-vgpu-mgr</Mono>
                        </>,
                        "vGPU",
                        "10,240 MiB",
                        "instance-0000084c",
                      ],
                      [
                        <>
                          <Num>41907</Num>
                        </>,
                        <>
                          <Mono>nvidia-vgpu-mgr</Mono>
                        </>,
                        "vGPU",
                        "10,240 MiB",
                        "instance-00000851",
                      ],
                      [
                        <>
                          <Num>42230</Num>
                        </>,
                        <>
                          <Mono>nvidia-vgpu-mgr</Mono>
                        </>,
                        "vGPU",
                        "5,120 MiB",
                        "instance-0000085a",
                      ],
                      [
                        <>
                          <Num>42644</Num>
                        </>,
                        <>
                          <Mono>nvidia-vgpu-mgr</Mono>
                        </>,
                        "vGPU",
                        "5,120 MiB",
                        "instance-00000860",
                      ],
                    ]
              }
            />
          </Tab>
          <Tab label="리소스 매핑">
            <DataTable
              minWidth={660}
              columns={[
                { name: "mdev UUID", weight: 22 },
                { name: "vGPU 타입", weight: 15 },
                { name: "libvirt VM", weight: 20 },
                { name: "OpenStack Instance", weight: 25 },
                { name: "상태", weight: 18 },
              ]}
              rows={
                !xid
                  ? mine.map((w) => [
                      <Dim>{w.kind === "VM" ? "mdev" : "Device Plugin"}</Dim>,
                      w.resource,
                      w.kind === "VM" ? w.name : <Dim>-</Dim>,
                      <L to={`/workloads?w=${encodeURIComponent(w.name)}`}>{w.name}</L>,
                      <Status kind={w.state[0]}>{w.state[1]}</Status>,
                    ])
                  : [
                      [
                        <>
                          <Mono>5f1c…a91e</Mono>
                        </>,
                        "A100-10C",
                        "instance-0000084c",
                        <>
                          <L to="/workloads?w=train-llm-01">train-llm-01</L>
                        </>,
                        <>
                          <Status kind="ok">ACTIVE</Status>
                        </>,
                      ],
                      [
                        <>
                          <Mono>8b02…77d4</Mono>
                        </>,
                        "A100-10C",
                        "instance-00000851",
                        <>
                          <L to="/platform">train-llm-02</L>
                        </>,
                        <>
                          <Status kind="ok">ACTIVE</Status>
                        </>,
                      ],
                      [
                        <>
                          <Mono>c3aa…0e19</Mono>
                        </>,
                        "A100-5C",
                        "instance-0000085a",
                        <>
                          <L to="/platform">infer-api-03</L>
                        </>,
                        <>
                          <Status kind="ok">ACTIVE</Status>
                        </>,
                      ],
                      [
                        <>
                          <Mono>e944…b5f0</Mono>
                        </>,
                        "A100-5C",
                        "instance-00000860",
                        <>
                          <L to="/workloads?w=notebook-17">notebook-17</L>
                        </>,
                        <>
                          <Status kind="warn">SHUTOFF</Status>
                        </>,
                      ],
                    ]
              }
            />
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
