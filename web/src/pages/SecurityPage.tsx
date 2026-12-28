// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Actions, Button, DataTable, Dim, KV, Mono, Note, Num, Page, Panel, Split, Status, Tag, Tab, TabPanel, useAction } from "@/components";
import { useState } from "react";

export default function SecurityPage() {
  const [users, setUsers] = useState<{ id: string; role: string; scope: string; auth: string }[]>([]);
  const [patterns, setPatterns] = useState<{ pattern: string; approval: string }[]>([]);
  const [dialog, ask] = useAction();
  const addUser = () =>
    ask({
      title: "사용자 추가",
      submitLabel: "추가",
      fields: [
        { name: "id", label: "사용자 ID", placeholder: "예: ops-05" },
        { name: "role", label: "역할", type: "select", options: ["Viewer", "Operator", "Approver", "Admin"], defaultValue: "Operator" },
        { name: "scope", label: "범위", type: "select", options: ["전체", "판교", "대전 DR"], defaultValue: "전체" },
        { name: "auth", label: "인증", type: "select", options: ["SSO", "로컬 계정"], defaultValue: "SSO" },
      ],
      onConfirm: (v) => {
        if (!/^[a-z][a-z0-9.-]*$/.test(v.id)) return "사용자 ID는 영문 소문자로 시작하고 소문자, 숫자, 점, 하이픈만 쓸 수 있습니다.";
        if (users.some((u) => u.id === v.id) || v.id === "admin-01") return `${v.id} 사용자가 이미 있습니다.`;
        setUsers((list) => [{ id: v.id, role: v.role, scope: v.scope, auth: v.auth }, ...list]);
      },
      done: "사용자를 추가했습니다.",
    });
  const addPattern = () =>
    ask({
      title: "명령 패턴 추가",
      submitLabel: "추가",
      fields: [
        { name: "pattern", label: "명령 패턴", placeholder: "예: nvidia-smi mig -lgip", hint: "여기 적은 형태와 일치하는 명령만 노드에서 실행합니다." },
        {
          name: "approval",
          label: "승인",
          type: "select",
          options: ["불필요", "필요"],
          defaultValue: "필요",
          hint: "상태를 바꾸는 명령은 승인을 필요로 두길 권합니다.",
        },
      ],
      onConfirm: (v) => {
        if (/[;&|`$><]/.test(v.pattern)) return "명령을 잇거나 바꿔 치는 기호(; & | ` $ > <)는 쓸 수 없습니다.";
        if (patterns.some((x) => x.pattern === v.pattern)) return "같은 패턴이 이미 있습니다.";
        setPatterns((list) => [{ pattern: v.pattern, approval: v.approval }, ...list]);
      },
      done: "명령 패턴을 추가했습니다.",
    });
  return (
    <Page title="사용자 · 권한" collected={false}>
      {dialog}
      <Split
        side={
          <>
            <Panel title="명령어 Allowlist">
              <DataTable
                minWidth={320}
                columns={[
                  { name: "명령 패턴", weight: 60 },
                  { name: "승인", weight: 40 },
                ]}
                rows={[
                  ...patterns.map((x) => [<Mono>{x.pattern}</Mono>, x.approval === "필요" ? <Status kind="info">필요</Status> : <Dim>불필요</Dim>]),
                  [
                    <>
                      <Mono>nvidia-smi -q</Mono>
                    </>,
                    <>
                      <Dim>불필요</Dim>
                    </>,
                  ],
                  [
                    <>
                      <Mono>nvidia-smi mig -lgip</Mono>
                    </>,
                    <>
                      <Dim>불필요</Dim>
                    </>,
                  ],
                  [
                    <>
                      <Mono>nvidia-smi mig -cgi * -C</Mono>
                    </>,
                    <>
                      <Dim>불필요</Dim>
                    </>,
                  ],
                  [
                    <>
                      <Mono>nvidia-smi mig -dci/-dgi *</Mono>
                    </>,
                    <>
                      <Dim>불필요</Dim>
                    </>,
                  ],
                  [
                    <>
                      <Mono>mdevctl stop -u &lt;uuid&gt;</Mono>
                    </>,
                    <>
                      <Status kind="info">필요</Status>
                    </>,
                  ],
                  [
                    <>
                      <Mono>nvidia-smi --gpu-reset -i *</Mono>
                    </>,
                    <>
                      <Status kind="info">필요</Status>
                    </>,
                  ],
                  [
                    <>
                      <Mono>systemctl reboot</Mono>
                    </>,
                    <>
                      <Status kind="info">필요</Status>
                    </>,
                  ],
                ]}
              />
              <Note kind="blue">목록에 없는 명령은 실행하지 않습니다. 인자는 형식 검사를 통과해야 합니다.</Note>
              <Actions>
                <Button icon="add" onClick={addPattern}>
                  패턴 추가
                </Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab
            label="사용자"
            actions={
              <>
                <Button variant="primary" icon="add" onClick={addUser}>
                  사용자 추가
                </Button>
              </>
            }
          >
            <DataTable
              minWidth={760}
              columns={[
                { name: "사용자", weight: 15 },
                { name: "역할", weight: 14 },
                { name: "범위", weight: 23 },
                { name: "인증", weight: 12 },
                { name: "마지막 로그인", weight: 22 },
                { name: "상태", weight: 14 },
              ]}
              rows={[
                ...users.map((u) => [
                  u.id,
                  <Tag kind={u.role === "Admin" ? "blue" : "gray"}>{u.role}</Tag>,
                  u.scope,
                  u.auth,
                  <Dim>로그인 전</Dim>,
                  <Status kind="ok">사용</Status>,
                ]),
                [
                  "admin-01",
                  <>
                    <Tag kind="blue">Admin</Tag>
                  </>,
                  "전체",
                  "SSO",
                  <>
                    <Num>2026-12-23 08:55:10</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "approver-01",
                  <>
                    <Tag kind="blue">Approver</Tag>
                  </>,
                  "전체",
                  "SSO",
                  <>
                    <Num>2026-12-23 11:19:02</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "ops-01",
                  <>
                    <Tag>Operator</Tag>
                  </>,
                  "판교 A존, 판교 B존",
                  "SSO",
                  <>
                    <Num>2026-12-23 09:58:41</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "ops-02",
                  <>
                    <Tag>Operator</Tag>
                  </>,
                  "판교 A존, 대전 DR",
                  "SSO",
                  <>
                    <Num>2026-12-23 10:59:13</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "viewer-07",
                  <>
                    <Tag>Read Only</Tag>
                  </>,
                  "전체",
                  "SSO",
                  <>
                    <Num>2026-12-19 17:20:44</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
                [
                  "svc-portal",
                  <>
                    <Tag>Read Only</Tag>
                  </>,
                  "전체",
                  "API 토큰",
                  <>
                    <Num>2026-12-23 14:05:00</Num>
                  </>,
                  <>
                    <Status kind="ok">사용</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="작업별 권한">
            <DataTable
              minWidth={760}
              columns={[
                { name: "작업", weight: 28 },
                { name: "Read Only", weight: 18 },
                { name: "Operator", weight: 18 },
                { name: "Approver", weight: 18 },
                { name: "Admin", weight: 18 },
              ]}
              rows={[
                [
                  "조회 · 리포트",
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "벤치마크 실행",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "MIG Instance 생성 · 삭제",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "mdev 삭제 (정합성 복구)",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="info">승인 후</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "MIG 모드 · 구성 변경",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="info">승인 후</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "GPU Reset",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="info">승인 후</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "Host 재부팅",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="info">승인 후</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "작업 승인",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
                [
                  "사용자 · Allowlist 관리",
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="off">불가</Status>
                  </>,
                  <>
                    <Status kind="ok">허용</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="SSH 접근 제어">
            <KV
              labelWidth={104}
              items={[
                ["접속 계정", "gpumgr (전용)"],
                ["sudo", "Allowlist 명령만"],
                ["경유", "Bastion 필수 (연구실 제외)"],
                ["키 교체 주기", "90일 · 다음 2027-02-10"],
                ["세션 기록", "모든 명령 저장"],
              ]}
            />
            <Actions>
              <Button to="/profiles">접속 프로필</Button>
            </Actions>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
