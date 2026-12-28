import type { ReactNode } from "react";
import { useInventory, type LiveNode, type LiveState, type NodeInventory, type Report } from "@/api/live";
import { Actions, Button, Note, Page, Panel, type StatusKind } from "@/components";

export const stateView: Record<LiveState, { kind: StatusKind; label: string }> = {
  pending: { kind: "warn", label: "수집 전" },
  connected: { kind: "ok", label: "연결됨" },
  slow: { kind: "warn", label: "응답 지연" },
  "auth-failed": { kind: "bad", label: "인증 실패" },
  disconnected: { kind: "bad", label: "연결 끊김" },
  error: { kind: "bad", label: "실행 실패" },
};

export const needsCheck = (n: LiveNode) => stateView[n.state].kind === "bad";
export const methodLabel = (n: LiveNode) => (n.method === "local" ? "이 장비" : "SSH");

/** RFC 3339 시각을 오늘이면 시:분:초, 아니면 월-일 시:분으로. 빈 값은 "없음". */
export function when(iso: string): string {
  if (!iso) return "없음";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString() ? `${time}:${p(d.getSeconds())}` : `${p(d.getMonth() + 1)}-${p(d.getDate())} ${time}`;
}

/** 가짜 GPU 로 수집한 값이 실제 값으로 읽히지 않게 한다. */
export function SourceNote({ source }: { source?: string }) {
  if (source === "mock") return <Note kind="blue">개발용 가짜 GPU(GPU_MANAGER_MOCK)에서 수집한 값입니다. 실제 장비의 상태가 아닙니다.</Note>;
  return null;
}

/** NVML 의 "00000000:C9:00.0" 과 sysfs 의 "0000:c9:00.0" 을 같은 모양으로 맞춘다. */
export const pciKey = (address: string) => address.toLowerCase().slice(-12);

export type Collected = { node: LiveNode; report: Report };

/**
 * 여러 노드에 걸친 실제 데이터 화면의 공통 틀.
 * 불러오는 중, 서버 오류, 등록된 노드 없음, 수집에 성공한 노드 없음을 한곳에서 처리하고,
 * 수집에 실패한 노드와 가짜 GPU 노드를 화면 위에 알린다.
 */
export function InventoryPage({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: (items: Collected[], all: NodeInventory[]) => ReactNode;
}) {
  const { data, isPending, error } = useInventory();
  if (isPending)
    return (
      <Page title={title}>
        <p>수집 데이터를 불러오는 중입니다.</p>
      </Page>
    );
  if (error)
    return (
      <Page title={title}>
        <Note kind="red">{error.message}</Note>
      </Page>
    );
  const all = data.items;
  const items = all.filter((i): i is Collected => i.report !== null);
  const failed = all.filter((i) => needsCheck(i.node));
  return (
    <Page title={title} actions={actions}>
      {failed.length > 0 && (
        <Note kind="red">
          {`수집에 실패한 노드 ${failed.length}개: ${failed.map((f) => `${f.node.name}(${stateView[f.node.state].label}${f.report ? `, ${when(f.node.lastSeen)} 값 표시` : ", 값 없음"})`).join(", ")}. 노드 접속에서 확인해 주세요.`}
        </Note>
      )}
      {items.some((i) => i.report.source === "mock") && <SourceNote source="mock" />}
      {items.length === 0 ? (
        <Panel title={all.length === 0 ? "등록된 노드가 없습니다" : "수집에 성공한 노드가 없습니다"}>
          <Note>
            {all.length === 0 ? "노드를 등록하면 60초마다 상태를 수집해 이 화면에 보여줍니다." : "노드 접속에서 접속 경로의 실패 단계를 확인해 주세요."}
          </Note>
          <Actions>
            <Button variant="primary" to={all.length === 0 ? "/nodes/new" : "/nodes"}>
              {all.length === 0 ? "노드 등록" : "노드 접속"}
            </Button>
          </Actions>
        </Panel>
      ) : (
        children(items, all)
      )}
    </Page>
  );
}
