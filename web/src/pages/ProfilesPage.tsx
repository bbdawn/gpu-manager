// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { useState } from "react";
import { Button, DataTable, Dim, LinkButton, Page, Panel, Status, Tag, useAction, type StatusKind } from "@/components";

type Profile = { name: string; method: string; via: string; auth: string; nodes: number; test: [StatusKind, string] };
const methods = ["Agent", "Agent · 중계", "SSH 직접", "SSH · Bastion"];
const initial: Profile[] = [
  { name: "agent-pangyo", method: "Agent", via: "", auth: "노드별 인증서 (mTLS)", nodes: 2, test: ["ok", "성공 · 2026-12-23 14:05:58"] },
  {
    name: "agent-relay-b",
    method: "Agent · 중계",
    via: "relay-b · 10.20.0.4:8443",
    auth: "노드별 인증서 (mTLS)",
    nodes: 2,
    test: ["warn", "지연 · 2026-12-23 14:04:31"],
  },
  {
    name: "ssh-pangyo-a",
    method: "SSH · Bastion",
    via: "bastion-a · 10.10.0.2:22",
    auth: "gpumgr · SSH 키",
    nodes: 1,
    test: ["ok", "성공 · 2026-12-23 14:05:10"],
  },
  {
    name: "ssh-dr",
    method: "SSH · Bastion",
    via: "bastion-dr · 10.30.0.2:22",
    auth: "gpumgr · SSH 키",
    nodes: 2,
    test: ["bad", "1대 실패 · 2026-12-23 13:12:40"],
  },
  { name: "ssh-lab", method: "SSH 직접", via: "", auth: "gpumgr · SSH 키", nodes: 1, test: ["bad", "실패 · 2026-12-22 19:30:40"] },
];

export default function ProfilesPage() {
  const [profiles, setProfiles] = useState(initial);
  const [dialog, ask] = useAction();
  // index 가 null 이면 새 프로필, 아니면 그 프로필을 수정한다. 인증 정보(키)는 화면에서 다루지 않는다.
  const edit = (index: number | null) => {
    const p = index === null ? null : profiles[index];
    ask({
      title: p ? `${p.name} 수정` : "접속 프로필 추가",
      submitLabel: p ? "저장" : "추가",
      fields: [
        { name: "name", label: "프로필 이름", defaultValue: p?.name, placeholder: "예: ssh-busan" },
        { name: "method", label: "접속 방식", type: "select", options: methods, defaultValue: p?.method },
        {
          name: "via",
          label: "경유지",
          defaultValue: p?.via,
          placeholder: "예: bastion-b · 10.50.0.2:22",
          optional: true,
          hint: "Bastion 또는 중계 서버. 직접 접속이면 비워 둡니다.",
        },
        {
          name: "account",
          label: "계정",
          defaultValue: p?.auth.split(" · ")[0] ?? "gpumgr",
          hint: "SSH 키와 인증서는 관리 서버에만 보관하며 여기서 보거나 입력하지 않습니다.",
        },
      ],
      onConfirm: (v) => {
        if (profiles.some((x, i) => x.name === v.name && i !== index)) return `${v.name} 프로필이 이미 있습니다.`;
        if (/경유|중계|Bastion/.test(v.method) && !v.via) return `${v.method} 방식은 경유지가 필요합니다.`;
        const next: Profile = {
          name: v.name,
          method: v.method,
          via: v.via,
          auth: v.method.startsWith("Agent") ? "노드별 인증서 (mTLS)" : `${v.account} · SSH 키`,
          nodes: p?.nodes ?? 0,
          test: p?.test ?? ["off", "테스트 전"],
        };
        setProfiles((list) => (index === null ? [...list, next] : list.map((x, i) => (i === index ? next : x))));
      },
      done: p ? "프로필을 저장했습니다." : "프로필을 추가했습니다. 노드에 연결한 뒤 연결 테스트를 실행해 주세요.",
    });
  };
  return (
    <Page title="접속 프로필" collected={false}>
      {dialog}
      <Panel
        title="접속 프로필"
        actions={
          <Button variant="primary" icon="add" onClick={() => edit(null)}>
            프로필 추가
          </Button>
        }
      >
        <DataTable
          minWidth={900}
          columns={[
            { name: "프로필", weight: 14 },
            { name: "접속 방식", weight: 15 },
            { name: "경유지", weight: 19 },
            { name: "계정 · 인증", weight: 18 },
            { name: "사용 노드", weight: 9, align: "right" },
            { name: "최근 연결 테스트", weight: 25 },
          ]}
          rows={profiles.map((p, n) => [
            <LinkButton onClick={() => edit(n)}>{p.name}</LinkButton>,
            <Tag kind={p.method.startsWith("Agent") ? "blue" : "gray"}>{p.method}</Tag>,
            p.via || <Dim>없음</Dim>,
            p.auth,
            String(p.nodes),
            <Status kind={p.test[0]}>{p.test[1]}</Status>,
          ])}
        />
      </Panel>
      <Panel title="방식별 지원 기능">
        <DataTable
          minWidth={900}
          columns={[
            { name: "기능", weight: 24 },
            { name: "Agent", weight: 19 },
            { name: "Agent · 중계", weight: 19 },
            { name: "SSH 직접", weight: 19 },
            { name: "SSH · Bastion", weight: 19 },
          ]}
          rows={[
            [
              "조회 (Inventory, 할당)",
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
            ],
            [
              "MIG · vGPU 생성과 삭제",
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
            ],
            ["갱신 방식", "실시간", "실시간", "60초 주기", "60초 주기"],
            [
              "Xid 실시간 이벤트",
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="off">지원 안 함</Status>
              </>,
              <>
                <Status kind="off">지원 안 함</Status>
              </>,
            ],
            ["재부팅 후 MIG 복구", "Agent가 수행", "Agent가 수행", "관리 서버가 수행", "관리 서버가 수행"],
            [
              "벤치마크 실행",
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
              <>
                <Status kind="ok">지원</Status>
              </>,
            ],
            ["노드에 여는 포트", "없음", "없음", "22", "22 (Bastion에서만)"],
            ["인증 정보 보관 위치", "노드별 인증서", "노드별 인증서", "관리 서버", "관리 서버"],
          ]}
        />
      </Panel>
    </Page>
  );
}
