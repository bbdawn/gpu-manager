// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Button, DataTable, Dim, Mono, Num, Page, Panel, Status, Toolbar, download } from "@/components";

// 내보내기에 쓰는 요약 행. 실제로는 서버가 현재 필터 조건으로 파일을 만든다.
const exportRows = [
  "2026-12-23 13:52:08,ops-02,GPU Reset 요청,gpu-node-03",
  "2026-12-23 13:41:03,ops-01,MIG Instance 생성,gpu-node-01",
  "2026-12-23 11:20:40,ops-02,mdev 삭제,gpu-node-21",
  "2026-12-23 11:19:02,approver-01,작업 승인,gpu-node-21",
  "2026-12-23 10:44:17,viewer-07,MIG Instance 삭제,gpu-node-01",
  "2026-12-23 10:02:19,ops-01,Driver 구성 검증,Host 5대",
  "2026-12-23 09:31:55,ops-01,명령 실행,gpu-node-12",
];

export default function AuditPage() {
  return (
    <Page title="감사 로그" collected={false}>
      <Panel title="작업 감사 로그">
        <Toolbar
          placeholder="사용자, 작업, Host를 입력해 주세요."
          chips={["전체", "변경 작업", "실패", "거부됨"]}
          match={{ "변경 작업": (r) => !/조회|로그인/.test(r.text), 거부됨: (r) => /거부|권한 없음|반려/.test(r.text) }}
          right={
            <Button icon="download" onClick={() => download("audit-log.csv", "일시,사용자,작업,대상 Host,결과\n" + exportRows.join("\n"))}>
              내보내기
            </Button>
          }
        />
        <DataTable
          minWidth={1040}
          columns={[
            { name: "일시", weight: 15 },
            { name: "사용자", weight: 9 },
            { name: "작업", weight: 16 },
            { name: "대상 Host", weight: 12 },
            { name: "실행 내용", weight: 25 },
            { name: "접속 IP", weight: 10 },
            { name: "결과", weight: 13 },
          ]}
          rows={[
            [
              <>
                <Num>2026-12-23 13:52:08</Num>
              </>,
              "ops-02",
              "GPU Reset 요청",
              "gpu-node-03",
              <>
                <Mono>nvidia-smi --gpu-reset -i 2</Mono>
              </>,
              <>
                <Num>10.10.4.21</Num>
              </>,
              <>
                <Status kind="info">승인 대기</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 13:41:03</Num>
              </>,
              "ops-01",
              "MIG Instance 생성",
              "gpu-node-01",
              "GPU 0 · MIG 1g.10gb · GI 9",
              <>
                <Num>10.10.4.18</Num>
              </>,
              <>
                <Status kind="ok">성공</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 11:20:40</Num>
              </>,
              "ops-02",
              "mdev 삭제",
              "gpu-node-21",
              <>
                <Mono>mdevctl stop -u 27f0…e8c3</Mono>
              </>,
              <>
                <Num>10.10.4.21</Num>
              </>,
              <>
                <Status kind="ok">성공</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 11:19:02</Num>
              </>,
              "approver-01",
              "작업 승인",
              "gpu-node-21",
              "Orphan mdev 정리 승인",
              <>
                <Num>10.10.4.9</Num>
              </>,
              <>
                <Status kind="ok">성공</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 10:44:17</Num>
              </>,
              "viewer-07",
              "MIG Instance 삭제",
              "gpu-node-01",
              "GPU 0 · GI 3",
              <>
                <Num>10.10.7.52</Num>
              </>,
              <>
                <Status kind="bad">권한 없음</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 10:02:19</Num>
              </>,
              "ops-01",
              "Driver 구성 검증",
              "Host 5대",
              "J-1042",
              <>
                <Num>10.10.4.18</Num>
              </>,
              <>
                <Status kind="bad">일부 실패</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 09:31:55</Num>
              </>,
              "ops-01",
              "명령 실행",
              "gpu-node-12",
              <>
                <Mono>rmmod nvidia</Mono>
              </>,
              <>
                <Num>10.10.4.18</Num>
              </>,
              <>
                <Status kind="bad">Allowlist 거부</Status>
              </>,
            ],
            [
              <>
                <Num>2026-12-23 08:55:10</Num>
              </>,
              "admin-01",
              "로그인",
              "",
              "SSO",
              <>
                <Num>10.10.4.2</Num>
              </>,
              <>
                <Status kind="ok">성공</Status>
              </>,
            ],
          ]}
        />
      </Panel>
      <Panel title="위험 작업 승인 이력">
        <DataTable
          minWidth={1040}
          columns={[
            { name: "작업", weight: 16 },
            { name: "대상", weight: 16 },
            { name: "요청자", weight: 10 },
            { name: "승인자", weight: 11 },
            { name: "승인 시점", weight: 17 },
            { name: "판정", weight: 10 },
            { name: "작업 결과", weight: 20 },
          ]}
          rows={[
            [
              "Orphan mdev 정리",
              "gpu-node-21",
              "ops-02",
              "approver-01",
              <>
                <Num>2026-12-23 11:19:02</Num>
              </>,
              <>
                <Status kind="ok">승인</Status>
              </>,
              <>
                <Status kind="ok">성공 · 4초</Status>
              </>,
            ],
            [
              "MIG 구성 변경",
              "gpu-node-01 / GPU 4",
              "ops-01",
              "approver-01",
              <>
                <Num>2026-12-23 10:30:48</Num>
              </>,
              <>
                <Status kind="ok">승인</Status>
              </>,
              <>
                <Status kind="ok">성공 · 48초</Status>
              </>,
            ],
            [
              "Host 재부팅",
              "gpu-node-12",
              "ops-01",
              "approver-01",
              <>
                <Num>2026-12-22 18:04:30</Num>
              </>,
              <>
                <Status kind="off">반려</Status>
              </>,
              <>
                <Dim>실행 안 함 · VM 6대 사용 중</Dim>
              </>,
            ],
            [
              "GPU Reset",
              "gpu-node-02 / GPU 3",
              "ops-02",
              "admin-01",
              <>
                <Num>2026-12-21 02:11:09</Num>
              </>,
              <>
                <Status kind="ok">승인</Status>
              </>,
              <>
                <Status kind="bad">실패 · GPU 사용 중</Status>
              </>,
            ],
          ]}
        />
      </Panel>
    </Page>
  );
}
