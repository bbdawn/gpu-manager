import { Spark } from "@/charts/Spark";
// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Bar, Button, Checklist, DataTable, L, Num, Page, Panel, Split, Status, Tiles, GpuFleetMap } from "@/components";

export default function DashboardPage() {
  return (
    <Page
      title="개요"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <Tiles
        items={[
          { label: "Host", value: "8" },
          { label: "물리 GPU", value: "54" },
          { label: "정상", value: "51", kind: "ok" },
          { label: "주의", value: "2", kind: "warn" },
          { label: "장애", value: "1", kind: "bad" },
          { label: "할당률", value: "68%", sub: "슬라이스 · vGPU · Passthrough 합산" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="확인 필요 항목">
              <Checklist
                items={[
                  {
                    state: "bad",
                    text: (
                      <>
                        <L to="/diagnostics">Xid 79 발생</L>
                      </>
                    ),
                    sub: "gpu-node-03 · GPU 2 · 2026-12-23 09:14:52",
                  },
                  {
                    state: "bad",
                    text: (
                      <>
                        <L to="/nodes">노드 연결 끊김</L>
                      </>
                    ),
                    sub: "gpu-lab-01 · 2026-12-22 19:30:40 이후",
                  },
                  {
                    state: "warn",
                    text: (
                      <>
                        <L to="/reconcile">Orphan mdev 3건</L>
                      </>
                    ),
                    sub: "gpu-node-21 · OpenStack에 없는 mdev",
                  },
                  {
                    state: "warn",
                    text: (
                      <>
                        <L to="/config">구성 Drift 2 Host</L>
                      </>
                    ),
                    sub: "gpu-node-12, gpu-node-22 · Driver 버전",
                  },
                  {
                    state: "warn",
                    text: (
                      <>
                        <L to="/hosts/gpu-node-01/topology">PCIe Link 저하</L>
                      </>
                    ),
                    sub: "gpu-node-01 · GPU 5 · Gen4 x8",
                  },
                  {
                    state: "warn",
                    text: (
                      <>
                        <L to="/maintenance">승인 대기 작업 1건</L>
                      </>
                    ),
                    sub: "gpu-node-03 · GPU Reset",
                  },
                ]}
              />
            </Panel>
            <Panel title="할당률 추이">
              <Spark label="전체 할당률 (7일)" unit="%" values={[61, 62, 64, 63, 66, 67, 68]} axis={["7일 전", "오늘"]} />
            </Panel>
            <Panel title="관리 단위">
              <DataTable
                minWidth={300}
                columns={[
                  { name: "단위", weight: 44 },
                  { name: "수", weight: 20, align: "right" },
                  { name: "확인 필요", weight: 36 },
                ]}
                rows={[
                  [<L to="/datacenter">데이터센터</L>, "3", <Status kind="ok">없음</Status>],
                  [<L to="/datacenter">Rack</L>, "5", <Status kind="bad">5</Status>],
                  [<L to="/hosts">Host</L>, "8", <Status kind="bad">6</Status>],
                  [<L to="/gpus">GPU 카드</L>, "54", <Status kind="bad">3</Status>],
                  [<L to="/allocation">GPU 자원</L>, "236", <Status kind="warn">7</Status>],
                  [<L to="/workloads">Workload · VM</L>, "66", <Status kind="warn">5</Status>],
                ]}
              />
            </Panel>
          </>
        }
      >
        <Panel title="GPU 현황 지도">
          <GpuFleetMap />
        </Panel>
        <Panel title="사이트별 GPU 할당">
          <DataTable
            minWidth={640}
            columns={[
              { name: "사이트", weight: 16 },
              { name: "Host", weight: 9, align: "right" },
              { name: "물리 GPU", weight: 11, align: "right" },
              { name: "할당 단위", weight: 13, align: "right" },
              { name: "할당", weight: 10, align: "right" },
              { name: "잔여", weight: 10, align: "right" },
              { name: "할당률", weight: 31 },
            ]}
            rows={[
              [
                "판교 A존",
                "3",
                "20",
                "100",
                "74",
                "26",
                <>
                  <Bar value={74} />
                </>,
              ],
              [
                "판교 B존",
                "2",
                "16",
                "16",
                "12",
                "4",
                <>
                  <Bar value={75} />
                </>,
              ],
              [
                "대전 DR",
                "2",
                "16",
                "112",
                "66",
                "46",
                <>
                  <Bar value={59} />
                </>,
              ],
              [
                "연구실",
                "1",
                "2",
                "8",
                "3",
                "5",
                <>
                  <Bar value={38} />
                </>,
              ],
            ]}
          />
        </Panel>
        <Panel
          title="최근 작업"
          actions={
            <>
              <Button to="/jobs">전체 이력</Button>
            </>
          }
        >
          <DataTable
            minWidth={640}
            columns={[
              { name: "작업", weight: 26 },
              { name: "대상 Host", weight: 18 },
              { name: "요청자", weight: 13 },
              { name: "상태", weight: 17 },
              { name: "종료 일시", weight: 26 },
            ]}
            rows={[
              [
                <>
                  <L to="/jobs">MIG Instance 생성</L>
                </>,
                "gpu-node-01",
                "ops-01",
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Num>2026-12-23 13:41:07</Num>
                </>,
              ],
              [
                <>
                  <L to="/jobs">Orphan mdev 정리</L>
                </>,
                "gpu-node-21",
                "ops-02",
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Num>2026-12-23 11:20:44</Num>
                </>,
              ],
              [
                <>
                  <L to="/jobs">Driver 구성 검증</L>
                </>,
                "gpu-node-01 외 4",
                "ops-01",
                <>
                  <Status kind="bad">일부 실패</Status>
                </>,
                <>
                  <Num>2026-12-23 10:02:19</Num>
                </>,
              ],
              [
                <>
                  <L to="/maintenance">GPU Reset</L>
                </>,
                "gpu-node-03",
                "ops-02",
                <>
                  <Status kind="info">승인 대기</Status>
                </>,
                "",
              ],
            ]}
          />
        </Panel>
      </Split>
    </Page>
  );
}
