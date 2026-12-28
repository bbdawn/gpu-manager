// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Actions, Button, Code, DataTable, Dim, KV, Num, Page, Panel, Split, Status, Tiles, Toolbar, download } from "@/components";
import { jobs, useOps } from "@/mocks/ops";

export default function JobsPage() {
  useOps();
  // 이번 접속에서 요청하거나 판정한 작업을 이력 맨 위에 보여준다.
  const recent = jobs.filter((j) => j.touched);
  return (
    <Page
      collected={false}
      title="작업 이력"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <Tiles
        items={[
          { label: "오늘 작업", value: "14" },
          { label: "완료", value: "11", kind: "ok" },
          { label: "실패", value: "1", kind: "bad" },
          { label: "실행 중", value: "1", kind: "info" },
          { label: "승인 대기", value: "2", kind: "info" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="J-1042 상세">
              <KV
                labelWidth={96}
                items={[
                  ["작업", "Driver 구성 검증"],
                  ["Workflow", "사전 검사 → 실행 → 사후 검증"],
                  ["대상", "Host 5대 (동시 2대)"],
                  ["요청자", "ops-01"],
                  ["재시도", "0 / 2"],
                  ["실패 원인", "Drift 1, 접속 실패 1"],
                ]}
              />
            </Panel>
            <Panel title="실행 로그 · gpu-node-12">
              <Code>{`[10:01:12] precheck ok
[10:01:14] run: nvidia-smi --query-gpu=driver_version
[10:01:15] 550.54.15
[10:01:15] verify: expected 550.90.07
[10:01:15] FAILED: driver version mismatch
[10:01:15] rollback: nothing to revert`}</Code>
              <Actions>
                <Button
                  icon="download"
                  onClick={() =>
                    download(
                      "J-1042.log",
                      "J-1042 MIG 구성 변경 · gpu-node-02\n1/4 사전 점검 완료\n2/4 MIG Instance 삭제 완료\n3/4 MIG Instance 생성 실패: Insufficient Resources\n",
                    )
                  }
                >
                  로그 내려받기
                </Button>
                <Button>복구 절차 보기</Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <Panel label="작업 이력">
          <Toolbar placeholder="작업, Host, 요청자를 입력해 주세요." chips={["전체", "실패", "실행 중", "승인 대기"]} />
          <DataTable
            minWidth={880}
            selected={recent.length}
            columns={[
              { name: "ID", weight: 9 },
              { name: "작업", weight: 20 },
              { name: "대상", weight: 17 },
              { name: "요청자", weight: 9 },
              { name: "승인자", weight: 12 },
              { name: "시작 일시", weight: 14 },
              { name: "소요", weight: 8, align: "right" },
              { name: "상태", weight: 11 },
            ]}
            rows={[
              ...recent.map((j) => [
                j.id,
                j.name,
                j.target,
                j.requester,
                j.approver || <Dim>대기</Dim>,
                <Num>{j.at}</Num>,
                <Num>{j.status === "완료" ? "1분 12초" : "-"}</Num>,
                <Status kind={j.status === "완료" ? "ok" : j.status === "반려" ? "off" : "info"}>{j.status}</Status>,
              ]),
              [
                <>J-1042</>,
                "Driver 구성 검증",
                "Host 5대",
                "ops-01",
                <>
                  <Dim>불필요</Dim>
                </>,
                <>
                  <Num>12-23 10:00:02</Num>
                </>,
                "2분 17초",
                <>
                  <Status kind="bad">일부 실패</Status>
                </>,
              ],
              [
                <>J-1041</>,
                "MIG Instance 생성",
                "gpu-node-01",
                "ops-01",
                <>
                  <Dim>불필요</Dim>
                </>,
                <>
                  <Num>12-23 13:41:03</Num>
                </>,
                "4초",
                <>
                  <Status kind="ok">완료</Status>
                </>,
              ],
              [
                <>J-1040</>,
                "Orphan mdev 정리",
                "gpu-node-21",
                "ops-02",
                "approver-01",
                <>
                  <Num>12-23 11:20:40</Num>
                </>,
                "4초",
                <>
                  <Status kind="ok">완료</Status>
                </>,
              ],
              [
                <>J-1039</>,
                "MIG 구성 변경",
                "gpu-node-01",
                "ops-01",
                "approver-01",
                <>
                  <Num>12-23 10:31:00</Num>
                </>,
                "48초",
                <>
                  <Status kind="ok">완료</Status>
                </>,
              ],
              [
                <>J-1038</>,
                "벤치마크 (GPU Latency)",
                "gpu-node-03",
                "ops-02",
                <>
                  <Dim>불필요</Dim>
                </>,
                <>
                  <Num>12-23 14:04:10</Num>
                </>,
                "",
                <>
                  <Status kind="info">실행 중</Status>
                </>,
              ],
              [
                <>J-1037</>,
                "GPU Reset",
                "gpu-node-03",
                "ops-02",
                <>
                  <Dim>대기</Dim>
                </>,
                "",
                "",
                <>
                  <Status kind="info">승인 대기</Status>
                </>,
              ],
            ]}
          />
        </Panel>
        <Panel
          title="J-1042 Host별 결과"
          actions={
            <>
              <Button variant="primary" icon="replay">
                실패 Host만 재시도
              </Button>
            </>
          }
        >
          <DataTable
            minWidth={760}
            columns={[
              { name: "Host", weight: 18 },
              { name: "사전 검사", weight: 16 },
              { name: "실행", weight: 16 },
              { name: "사후 검증", weight: 16 },
              { name: "결과", weight: 34 },
            ]}
            rows={[
              [
                "gpu-node-01",
                <>
                  <Status kind="ok">통과</Status>
                </>,
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Status kind="ok">통과</Status>
                </>,
                "Driver 550.90.07 확인",
              ],
              [
                "gpu-node-02",
                <>
                  <Status kind="ok">통과</Status>
                </>,
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Status kind="ok">통과</Status>
                </>,
                "Driver 550.90.07 확인",
              ],
              [
                "gpu-node-11",
                <>
                  <Status kind="ok">통과</Status>
                </>,
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Status kind="ok">통과</Status>
                </>,
                "Driver 550.90.07 확인",
              ],
              [
                "gpu-node-12",
                <>
                  <Status kind="ok">통과</Status>
                </>,
                <>
                  <Status kind="ok">완료</Status>
                </>,
                <>
                  <Status kind="bad">실패</Status>
                </>,
                "Driver 550.54.15 (기준과 다름)",
              ],
              [
                "gpu-node-22",
                <>
                  <Status kind="bad">실패</Status>
                </>,
                <>
                  <Status kind="off">건너뜀</Status>
                </>,
                <>
                  <Status kind="off">건너뜀</Status>
                </>,
                "SSH 인증 실패",
              ],
            ]}
          />
        </Panel>
      </Split>
    </Page>
  );
}
