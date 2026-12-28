import { Bar, Button, DataTable, Dim, L, Page, Panel, Status, Tiles, Toolbar, type StatusKind, MiniGpus } from "@/components";
import { useScope } from "@/layout/scope";
import { datacenterOf, hosts, rackOf, useInfra, type Host } from "@/mocks/infra";

const agentView: Record<Host["agentState"], { kind: StatusKind; label: string }> = {
  connected: { kind: "ok", label: "연결됨" },
  slow: { kind: "warn", label: "응답 지연" },
  none: { kind: "off", label: "미사용 (SSH)" },
  down: { kind: "bad", label: "접속 불가" },
};

/** Node / Host 단위: 서버 상태, OS, Driver, Agent, 장애를 한 표에서 본다. */
export default function HostListPage() {
  const scope = useScope();
  useInfra();
  const list = hosts.filter((h) => {
    const rack = rackOf(h.rack);
    // 위치를 아직 지정하지 않은 Host 는 범위를 좁히지 않았을 때만 보인다.
    if (!rack) return scope.datacenter === "all";
    return (scope.datacenter === "all" || rack.datacenter === scope.datacenter) && (scope.zone === "all" || rack.zone === scope.zone);
  });
  const count = (f: (h: Host) => boolean) => String(list.filter(f).length);
  const baseline = "550.90.07";

  return (
    <Page
      title="Host"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
          <Button variant="primary" icon="add" to="/nodes/new">
            Host 등록
          </Button>
        </>
      }
    >
      <Tiles
        items={[
          { label: "Host", value: String(list.length) },
          { label: "정상", value: count((h) => h.health === "ok"), kind: "ok" },
          { label: "주의", value: count((h) => h.health === "warn"), kind: "warn" },
          { label: "장애", value: count((h) => h.health === "bad"), kind: "bad" },
          { label: "Driver 기준 불일치", value: count((h) => h.driver !== baseline), kind: "warn", sub: `기준 ${baseline}` },
          { label: "Agent 연결", value: `${count((h) => h.agentState === "connected")} / ${count((h) => h.agent !== null)}` },
        ]}
      />
      <Panel label="Host 목록">
        <Toolbar
          placeholder="Host 이름 또는 Rack을 입력해 주세요."
          chips={["전체", "주의 · 장애만", "Agent", "SSH"]}
          match={{ Agent: (r) => !r.text.includes("SSH"), SSH: (r) => r.text.includes("SSH") }}
        />
        <DataTable
          minWidth={1180}
          columns={[
            { name: "Host", weight: 10 },
            { name: "위치", weight: 10 },
            { name: "Rack", weight: 5 },
            { name: "모델", weight: 8 },
            { name: "GPU", weight: 11 },
            { name: "할당", weight: 13 },
            { name: "OS", weight: 12 },
            { name: "Kernel", weight: 10 },
            { name: "Driver", weight: 11 },
            { name: "Agent", weight: 11 },
            { name: "상태", weight: 21 },
          ]}
          rows={list.map((h) => {
            const rack = rackOf(h.rack);
            return [
              <L to={`/hosts/${h.name}`}>{h.name}</L>,
              rack ? `${datacenterOf(rack.datacenter)?.name} ${rack.zone}` : <Status kind="off">위치 미지정</Status>,
              rack ? <L to={`/racks/${rack.id}`}>{rack.id}</L> : <Dim>-</Dim>,
              h.model,
              <>
                {`${h.gpuModel.split(" ")[0]} × ${h.gpus}`}
                <MiniGpus host={h.name} />
              </>,
              <Bar value={Math.round((h.allocated * 100) / h.capacity)} width={48} label={`${h.allocated} / ${h.capacity}`} />,
              h.os,
              h.kernel,
              h.driver === baseline ? h.driver : <Status kind="warn">{h.driver}</Status>,
              <Status kind={agentView[h.agentState].kind}>
                {agentView[h.agentState].label}
                {h.agent && <Dim> {h.agent}</Dim>}
              </Status>,
              <Status kind={h.health}>{h.issue ?? "정상"}</Status>,
            ];
          })}
        />
      </Panel>
    </Page>
  );
}
