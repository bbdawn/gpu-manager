// 불일치 항목은 화면 안의 목업 상태로 들고 있고, 복구를 실행하면 작업 저장소(mocks/ops)에 기록한다.
import { useState } from "react";
import {
  Actions,
  Button,
  Checklist,
  Code,
  DataTable,
  KV,
  Mono,
  Note,
  Num,
  Page,
  Panel,
  Plan,
  Split,
  Status,
  SubTitle,
  Tag,
  Tiles,
  Toolbar,
  toast,
  useAction,
  type StatusKind,
  RowMenu,
} from "@/components";
import { now, requestJob } from "@/mocks/ops";

type State = "승인 대기" | "조치 필요" | "복구 완료" | "반려" | "무시";
type Item = {
  type: "Orphan mdev" | "유령 리소스" | "VM-GPU 불일치" | "MIG 불일치";
  host: string;
  res: string;
  full: string;
  gpu: string;
  hostState: string;
  osState: string;
  state: State;
  found: string;
  evidence: string[];
  action: string;
  job: string;
};

const orphan = (res: string, full: string, osState: string, state: State, found: string): Item => ({
  type: "Orphan mdev",
  host: "gpu-node-21",
  res,
  full,
  gpu: "GPU 4 · 0000:81:00.4",
  hostState: "mdev 존재, VM 없음",
  osState,
  state,
  found,
  evidence: ["qemu 프로세스 참조 없음", "libvirt 도메인 XML 참조 없음", "OpenStack Instance 없음", "NVML 활성 vGPU 목록에 없음"],
  action: `mdevctl stop -u ${full}`,
  job: "Orphan mdev 정리",
});

const initial: Item[] = [
  orphan("9c1e…52ab", "9c1e7a30-4b1d-4f0a-8e55-0d41c3a752ab", "Instance 없음", "승인 대기", "2026-12-23 11:02:10"),
  orphan("27f0…e8c3", "27f0b1c4-77aa-4e19-9d02-5b6f10c9e8c3", "Instance 없음", "조치 필요", "2026-12-23 11:02:10"),
  orphan("b6d4…1107", "b6d4e2f9-0c35-41d7-b1a8-93e4d2a71107", "Instance 삭제됨", "조치 필요", "2026-12-23 11:02:11"),
  {
    type: "유령 리소스",
    host: "gpu-node-02",
    res: "e01b…9a44",
    full: "e01b55d2-6a3e-4c11-8f70-2c9d7b3a9a44",
    gpu: "GPU 3 · 0000:5e:00.0",
    hostState: "mdev 없음",
    osState: "ACTIVE · 1g.10gb 할당",
    state: "조치 필요",
    found: "2026-12-23 14:00:02",
    evidence: ["Host의 mdev 목록에 없음", "Placement 할당 기록 있음", "Instance ACTIVE"],
    action: "Placement 할당 기록 정리 후 Instance 재배치 요청",
    job: "유령 리소스 정리",
  },
  {
    type: "VM-GPU 불일치",
    host: "gpu-node-03",
    res: "notebook-17",
    full: "notebook-17",
    gpu: "GPU 1",
    hostState: "A100-5C 연결",
    osState: "Flavor A100-10C",
    state: "조치 필요",
    found: "2026-12-23 14:00:02",
    evidence: ["libvirt XML의 mdev 타입 A100-5C", "Flavor 요청 타입 A100-10C"],
    action: "Flavor에 맞는 vGPU 타입으로 재연결 (VM 중지 필요)",
    job: "VM-GPU 연결 복구",
  },
  {
    type: "VM-GPU 불일치",
    host: "gpu-node-01",
    res: "infer-api-01",
    full: "infer-api-01",
    gpu: "GPU 0 · GI 9",
    hostState: "GPU 0 · GI 9",
    osState: "GPU 1로 기록",
    state: "조치 필요",
    found: "2026-12-23 14:00:02",
    evidence: ["libvirt XML의 mdev가 GPU 0에 있음", "관리 DB에는 GPU 1로 기록"],
    action: "관리 DB의 매핑을 Host 실제 상태로 갱신",
    job: "VM-GPU 연결 복구",
  },
  {
    type: "MIG 불일치",
    host: "gpu-node-21",
    res: "GPU 4",
    full: "GPU 4",
    gpu: "GPU 4 · 0000:81:00.4",
    hostState: "1g.5gb × 2",
    osState: "기준 1g.5gb × 7",
    state: "복구 완료",
    found: "2026-12-22 09:10:44",
    evidence: ["NVML GI 2개", "기준 레이아웃 GI 7개"],
    action: "기준 레이아웃으로 GI/CI 재생성",
    job: "MIG 구성 변경",
  },
];
const stateKind: Record<State, StatusKind> = { "승인 대기": "info", "조치 필요": "warn", "복구 완료": "ok", 반려: "off", 무시: "off" };
const open = (i: Item) => i.state === "승인 대기" || i.state === "조치 필요";

export default function ReconcilePage() {
  const [items, setItems] = useState(initial);
  const [index, setIndex] = useState(0);
  const [checked, setChecked] = useState("2026-12-23 14:00:02");
  const [dialog, ask] = useAction();
  const item = items[index];
  const mark = (targets: number[], state: State) => setItems((list) => list.map((it, i) => (targets.includes(i) ? { ...it, state } : it)));
  const setState = (state: State) => mark([index], state);
  // 복구는 대상을 인자로 받는다. 표의 작업 메뉴와 여러 건 선택이 같은 확인 창을 쓴다.
  const run = (targets: number[], after?: () => void) => {
    const list = targets.map((t) => items[t]);
    ask({
      title: list.length > 1 ? `복구 실행 (${list.length}건)` : "복구 실행",
      submitLabel: "승인하고 실행",
      body: <Plan items={[...list.map((it) => `${it.host}의 ${it.type} (${it.res}): ${it.action}`), "실행 후 정합성을 다시 검사"]} />,
      onConfirm: () => {
        list.forEach((it) => requestJob(it.job, it.host, { risk: "보통", detail: `${it.type} ${it.res}` }));
        mark(targets, "복구 완료");
        after?.();
      },
      done:
        list.length > 1 ? `${list.length}건의 복구를 실행했습니다. 작업 이력에 기록했습니다.` : `${list[0].job}을(를) 실행했습니다. 작업 이력에 기록했습니다.`,
    });
  };
  const count = (type: Item["type"]) => String(items.filter((i) => i.type === type && open(i)).length);

  return (
    <Page
      title="정합성"
      actions={
        <Button
          variant="primary"
          icon="sync"
          onClick={() => {
            setChecked(now());
            toast(`검사를 다시 실행했습니다. 처리할 항목 ${items.filter(open).length}건.`);
          }}
        >
          검사 실행
        </Button>
      }
    >
      {dialog}
      <Tiles
        minWidth={170}
        items={[
          { label: "Orphan mdev", value: count("Orphan mdev"), kind: "warn", sub: "Host에만 존재" },
          { label: "유령 리소스", value: count("유령 리소스"), kind: "bad", sub: "DB에만 존재" },
          { label: "VM-GPU 불일치", value: count("VM-GPU 불일치"), kind: "bad" },
          { label: "MIG 상태 불일치", value: count("MIG 불일치"), kind: "warn" },
          { label: "마지막 검사", value: checked.slice(11, 16), sub: checked },
        ]}
      />
      <Split
        side={
          <Panel title="복구 방안">
            <KV
              labelWidth={96}
              items={[
                ["유형", item.type],
                ["Host", item.host],
                ["리소스", <Mono>{item.full}</Mono>],
                ["물리 GPU", item.gpu],
                ["탐지 일시", <Num>{item.found}</Num>],
                ["처리", <Status kind={stateKind[item.state]}>{item.state}</Status>],
              ]}
            />
            <SubTitle>판단 근거</SubTitle>
            <Checklist items={item.evidence.map((text) => ({ state: "ok" as const, text }))} />
            <SubTitle>실행 조치</SubTitle>
            <Code>{item.action}</Code>
            {open(item) ? (
              <Actions>
                <Button variant="primary" onClick={() => run([index])}>
                  승인 후 실행
                </Button>
                <Button onClick={() => setState("반려")}>반려</Button>
                <Button onClick={() => setState("무시")}>무시 처리</Button>
              </Actions>
            ) : (
              <Note kind={item.state === "복구 완료" ? "green" : "gray"}>
                {item.state === "복구 완료" ? "복구를 마친 항목입니다." : `${item.state} 처리한 항목입니다.`}
              </Note>
            )}
          </Panel>
        }
      >
        <Panel label="불일치 항목">
          <Toolbar placeholder="Host 또는 리소스를 입력해 주세요." chips={[`전체 ${items.length}`, "Orphan mdev", "유령 리소스", "VM-GPU", "MIG"]} />
          <DataTable
            minWidth={900}
            selected={index}
            onSelect={setIndex}
            columns={[
              { name: "유형", weight: 15 },
              { name: "Host", weight: 12 },
              { name: "리소스", weight: 16 },
              { name: "Host 실제 상태", weight: 18 },
              { name: "OpenStack 상태", weight: 18 },
              { name: "처리", weight: 14 },
              { name: "작업", weight: 7 },
            ]}
            bulk={{
              label: "선택 항목 복구 실행",
              disabled: (n) => (open(items[n]) ? false : "처리가 끝난 항목"),
              onRun: (picked, clear) => run(picked, clear),
            }}
            rows={items.map((i, n) => [
              <Tag kind={i.type === "유령 리소스" || i.type === "VM-GPU 불일치" ? "red" : "gray"}>{i.type}</Tag>,
              i.host,
              i.res.includes("…") ? <Mono>{i.res}</Mono> : i.res,
              i.hostState,
              i.osState,
              <Status kind={stateKind[i.state]}>{i.state}</Status>,
              <RowMenu
                label={`${i.host} ${i.res}`}
                items={[
                  { label: "복구 실행", onClick: () => run([n]), disabled: open(i) ? false : "처리 끝남" },
                  { label: "반려", onClick: () => mark([n], "반려"), disabled: open(i) ? false : "처리 끝남" },
                  { label: "무시 처리", onClick: () => mark([n], "무시"), disabled: open(i) ? false : "처리 끝남" },
                ]}
              />,
            ])}
          />
        </Panel>
      </Split>
    </Page>
  );
}
