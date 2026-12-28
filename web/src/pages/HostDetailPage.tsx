import { gpuPath } from "@/mocks/gpus";
import { useState } from "react";
import { useParams } from "react-router";
import {
  Actions,
  Bar,
  Button,
  DataTable,
  Dim,
  HostTabs,
  KV,
  L,
  Mono,
  Note,
  Num,
  Page,
  Panel,
  Split,
  Status,
  Tag,
  Tiles,
  Tab,
  TabPanel,
  IconButton,
  SubTitle,
  Grid,
} from "@/components";
import { datacenterOf, hostOf, rackOf, trailTo, useInfra } from "@/mocks/infra";
import { ipmiOf, linksOf } from "@/mocks/oob";
import { HostPlaceForm } from "./InfraForms";

/** Host 한 대의 개요: 서버 상태, OS, Driver, Agent, GPU 카드, 최근 이벤트. */
export default function HostDetailPage() {
  const { hostId = "" } = useParams();
  useInfra();
  const [placing, setPlacing] = useState(false);
  const host = hostOf(hostId);
  if (!host) {
    return (
      <Page title="Host를 찾을 수 없음" crumb={{ to: "/hosts", label: "Host" }}>
        <Panel>
          <p>{hostId} Host가 등록돼 있지 않습니다.</p>
        </Panel>
      </Page>
    );
  }
  const rack = rackOf(host.rack);
  const short = host.gpuModel.split(" ")[0];
  const mode = short === "H200" ? "Passthrough" : short === "A100" && host.name === "gpu-node-03" ? "vGPU" : "MIG";
  const down = host.agentState === "down";
  const ipmi = ipmiOf(host);
  const links = linksOf(host.name);

  return (
    <Page
      title={host.name}
      trail={trailTo({ host: host.name }).slice(0, 3).concat({ label: host.name })}
      actions={
        <>
          <Button to={`/maintenance?target=${encodeURIComponent(host.name)}`}>유지보수 작업</Button>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <HostPlaceForm open={placing} host={host.name} onClose={() => setPlacing(false)} />
      <HostTabs current="overview" />
      {host.issue && <Note kind={host.health === "bad" ? "red" : "gray"}>{host.issue}</Note>}
      <Tiles
        items={[
          { label: "상태", value: { ok: "정상", warn: "주의", bad: "장애" }[host.health], kind: host.health },
          { label: "물리 GPU", value: String(host.gpus), sub: host.gpuModel },
          { label: "할당", value: `${host.allocated} / ${host.capacity}`, sub: "할당 단위 기준" },
          { label: "전력", value: `${(host.powerW / 1000).toFixed(1)} kW` },
          { label: "가동 시간", value: down ? "확인 불가" : "41일" },
          { label: "연결 VM", value: down ? "확인 불가" : String(Math.round(host.allocated / 3)) },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="시스템">
              <KV
                labelWidth={88}
                items={[
                  ["모델", `Dell PowerEdge ${host.model}`],
                  ["시리얼", <Mono>SVC{host.name.replace(/\D/g, "").padStart(4, "0")}X</Mono>],
                  ["OS", host.os],
                  ["Kernel", host.kernel],
                  ["BIOS", "2.3.5"],
                  [
                    "BMC",
                    <Mono>
                      10.0.{rack ? rack.id.replace(/\D/g, "") : "0"}.{host.u}
                    </Mono>,
                  ],
                ]}
              />
            </Panel>
            <Panel title="소프트웨어">
              <KV
                labelWidth={88}
                items={[
                  ["Driver", host.driver === "550.90.07" ? host.driver : <Status kind="warn">{host.driver} (기준 550.90.07)</Status>],
                  ["CUDA", "12.4"],
                  ["DCGM", "3.3.6"],
                  ["Agent", host.agent ? `${host.agent}` : <Dim>미사용 (SSH 방식)</Dim>],
                  [
                    "접속 상태",
                    <Status kind={{ connected: "ok", slow: "warn", none: "ok", down: "bad" }[host.agentState] as "ok"}>
                      {{ connected: "연결됨", slow: "응답 지연", none: "연결됨", down: "접속 불가" }[host.agentState]}
                    </Status>,
                  ],
                ]}
              />
              <Actions>
                <Button to="/config">구성 · Drift</Button>
                <Button to="/nodes">노드 접속</Button>
              </Actions>
            </Panel>
            <Panel title="위치" actions={<IconButton icon="edit" label="위치 수정" onClick={() => setPlacing(true)} />}>
              <KV
                labelWidth={88}
                items={
                  rack
                    ? [
                        ["데이터센터", datacenterOf(rack.datacenter)?.name],
                        ["구역", rack.zone],
                        ["Rack", <L to={`/racks/${rack.id}`}>{rack.id}</L>],
                        ["U 위치", `U${host.u}-${host.u + 3}`],
                        ["흡기 온도", rack.inletC ? `${rack.inletC}℃` : "수집 전"],
                      ]
                    : [["Rack", <Status kind="off">위치 미지정</Status>]]
                }
              />
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="GPU 카드">
            <DataTable
              minWidth={760}
              columns={[
                { name: "GPU", weight: 10 },
                { name: "모델", weight: 16 },
                { name: "모드", weight: 13 },
                { name: "사용률", weight: 16 },
                { name: "메모리", weight: 19 },
                { name: "온도", weight: 8, align: "right" },
                { name: "상태", weight: 18 },
              ]}
              rows={Array.from({ length: host.gpus }, (_, i) => {
                const util = down ? 0 : [72, 64, 96, 41, 12, 31, 0, 0][i % 8];
                const bad = host.issue?.includes(`GPU ${i} `);
                return [
                  <L to={gpuPath(host.name, i)}>{`GPU ${i}`}</L>,
                  host.gpuModel,
                  <Tag kind={mode === "Passthrough" ? "gray" : "blue"}>{mode}</Tag>,
                  <Bar value={util} width={56} />,
                  <Bar
                    value={Math.min(util + 8, 100)}
                    width={56}
                    label={down ? "확인 불가" : `${Math.round(((util + 8) / 100) * parseInt(host.gpuModel.split(" ")[1]))} GiB`}
                  />,
                  down ? "" : `${52 + Math.round(util / 4)}℃`,
                  down ? (
                    <Status kind="off">확인 불가</Status>
                  ) : bad ? (
                    <Status kind={host.health}>{host.issue!.replace(`GPU ${i} `, "")}</Status>
                  ) : (
                    <Status kind="ok">정상</Status>
                  ),
                ];
              })}
            />
          </Tab>
          <Tab label="최근 이벤트">
            <DataTable
              minWidth={760}
              columns={[
                { name: "일시", weight: 20 },
                { name: "출처", weight: 14 },
                { name: "내용", weight: 46 },
                { name: "심각도", weight: 20 },
              ]}
              rows={[
                [<Num>2026-12-23 13:41:07</Num>, <Tag>작업</Tag>, "MIG Instance 생성 완료 (ops-01)", <Status kind="ok">정보</Status>],
                [
                  <Num>2026-12-23 09:14:52</Num>,
                  <Tag>Kernel</Tag>,
                  host.issue ?? "특이 사항 없음",
                  <Status kind={host.health === "ok" ? "ok" : host.health}>{host.health === "ok" ? "정보" : host.health === "bad" ? "치명" : "경고"}</Status>,
                ],
                [<Num>2026-12-22 03:00:00</Num>, <Tag>Agent</Tag>, "Inventory 수집 완료", <Status kind="ok">정보</Status>],
              ]}
            />
          </Tab>
          <Tab label="하드웨어 · 연결">
            <Grid minWidth={320}>
              <div>
                <SubTitle>하드웨어 상태 (IPMI)</SubTitle>
                {down && <Note>OS 접속은 끊겼지만 BMC는 응답합니다. 아래 값은 IPMI로 읽은 것입니다.</Note>}
                <KV
                  labelWidth={88}
                  items={[
                    ["전원", <Status kind={ipmi.power === "On" ? "ok" : "off"}>{ipmi.power === "On" ? "켜짐" : "꺼짐"}</Status>],
                    ["소비 전력", `${ipmi.powerW.toLocaleString()} W`],
                    ["흡기 / CPU", `${ipmi.inletC}℃ / ${ipmi.cpuC}℃`],
                    ["팬", <Status kind={ipmi.fans.ok === ipmi.fans.total ? "ok" : "warn"}>{`${ipmi.fans.ok} / ${ipmi.fans.total} 정상`}</Status>],
                    ["전원 장치", <Status kind={ipmi.psus.ok === ipmi.psus.total ? "ok" : "warn"}>{`${ipmi.psus.ok} / ${ipmi.psus.total} 정상`}</Status>],
                    ["이벤트 로그", ipmi.sel.length ? `미확인 ${ipmi.sel.length}건` : <Dim>미확인 이벤트 없음</Dim>],
                    ...ipmi.sel.map((e) => [e.at, <Status kind={e.severity}>{e.text}</Status>] as [string, React.ReactNode]),
                  ]}
                />
              </div>
              <div>
                <SubTitle>스위치 연결 (LLDP)</SubTitle>
                {links.length === 0 ? (
                  <Note>Rack에 배치되지 않았거나 LLDP 이웃이 없습니다.</Note>
                ) : (
                  <KV
                    labelWidth={88}
                    items={links.map(({ sw, port }) => [
                      port.neighborPort ?? "-",
                      <>
                        <Status kind={port.up ? "ok" : "bad"}>{port.up ? "Up" : "Down"}</Status> <L to="/switches">{sw.name}</L> <Dim>{port.port}</Dim>
                      </>,
                    ])}
                  />
                )}
              </div>
            </Grid>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
