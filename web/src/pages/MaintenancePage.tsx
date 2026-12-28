// 작업 요청과 승인은 목업 저장소(mocks/ops)를 거친다. 실제로는 서버의 작업 큐가 이 자리를 맡는다.
import { useState } from "react";
import { useSearchParams } from "react-router";
import {
  Actions,
  Button,
  Checklist,
  Code,
  DataTable,
  KV,
  Note,
  Num,
  Page,
  Panel,
  Plan,
  Split,
  Status,
  Steps,
  Tag,
  toast,
  useAction,
  type StatusKind,
} from "@/components";
import { decideJob, jobs, now, requestJob, useOps, type Job, type JobStatus } from "@/mocks/ops";

const kinds: Record<string, { risk: Job["risk"]; command: string; verify: string }> = {
  "GPU Reset": { risk: "높음", command: "nvidia-smi --gpu-reset -i <GPU>", verify: "dcgmi diag -r 3" },
  "Orphan mdev 정리": { risk: "보통", command: "mdevctl stop -u <UUID>", verify: "정합성 재검사" },
  "MIG 구성 변경": { risk: "높음", command: "MIG 모드 전환 · GI/CI 재구성", verify: "MIG 구성 비교" },
  "Host 재부팅": { risk: "높음", command: "systemctl reboot", verify: "Agent 재연결 · GPU 수 확인" },
  "Driver 구성 변경": { risk: "높음", command: "드라이버 바인딩 전환", verify: "드라이버 · IOMMU 재점검" },
};
const statusView: Record<JobStatus, StatusKind> = { "승인 대기": "info", 완료: "ok", 반려: "off" };

export default function MaintenancePage() {
  useOps();
  const [params] = useSearchParams();
  const wantTarget = params.get("target");
  const wantKind = params.get("job");
  const [dialog, ask] = useAction();
  const [picked, setPicked] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState("2026-12-23 13:52:01");

  // 다른 화면에서 대상을 들고 넘어오면 그 대상의 대기 중인 작업을, 없으면 새 요청 초안을 보여준다.
  const waiting = wantTarget ? jobs.find((j) => j.target === wantTarget && j.status === "승인 대기" && (!wantKind || j.name === wantKind)) : undefined;
  const job = jobs.find((j) => j.id === picked) ?? waiting ?? (wantTarget ? undefined : jobs[0]);
  const draft = !job && wantTarget ? { name: wantKind ?? "새 작업", target: wantTarget } : null;
  const title = job ? `${job.name} · ${job.target}` : draft ? `${draft.name} · ${draft.target}` : "작업 없음";
  const kind = kinds[job?.name ?? draft?.name ?? ""] ?? kinds["GPU Reset"];

  const openRequest = () =>
    ask({
      title: "작업 요청",
      submitLabel: "요청",
      fields: [
        { name: "name", label: "작업", type: "select", options: Object.keys(kinds), defaultValue: draft?.name ?? job?.name },
        { name: "target", label: "대상", defaultValue: draft?.target ?? job?.target, placeholder: "예: gpu-node-03 / GPU 2", hint: "Host 또는 Host / GPU" },
        { name: "reason", label: "사유", placeholder: "예: Xid 79 · DR-20261223-001" },
      ],
      onConfirm: (v) => {
        if (jobs.some((j) => j.name === v.name && j.target === v.target && j.status === "승인 대기")) return "같은 대상에 같은 작업이 이미 승인 대기 중입니다.";
        setPicked(requestJob(v.name, v.target, { approval: true, risk: kinds[v.name].risk, detail: v.reason }).id);
      },
      done: "작업을 요청했습니다. 승인 후 실행됩니다.",
    });
  const decide = (approve: boolean) =>
    job &&
    ask({
      title: approve ? "작업 승인" : "작업 반려",
      submitLabel: approve ? "승인" : "반려",
      // GPU Reset 과 재부팅은 실행 중인 작업을 끊으므로 대상 이름을 입력해야 승인된다.
      confirmText: approve && /Reset|재부팅/.test(job.name) ? job.target : undefined,
      body: approve ? (
        <Plan items={[`${job.target}에서 ${job.name} 실행`, `사전 검사를 다시 수행한 뒤 실행: ${kind.command}`, `사후 검증: ${kind.verify}`]} />
      ) : (
        <p>{`${job.name} · ${job.target} 요청을 반려합니다.`}</p>
      ),
      onConfirm: () => decideJob(job.id, approve),
      done: approve ? `${job.name}을(를) 승인해 실행했습니다. 결과는 작업 이력에서 볼 수 있습니다.` : "요청을 반려했습니다.",
    });

  return (
    <Page title="유지보수 작업" collected={false}>
      {dialog}
      <Panel
        title={title}
        actions={
          job?.status === "승인 대기" ? (
            <Button danger onClick={() => decide(false)}>
              요청 취소
            </Button>
          ) : draft ? (
            <Button variant="primary" icon="add" onClick={openRequest}>
              이 대상으로 작업 요청
            </Button>
          ) : undefined
        }
      >
        <Steps
          items={[
            { label: "사전 검사", state: "done", sub: "6개 중 6개 통과" },
            {
              label: "승인",
              state: job?.status === "승인 대기" ? "now" : job ? "done" : "todo",
              sub: job?.status === "반려" ? "반려됨" : job?.approver || "승인자 대기",
            },
            { label: "실행", state: job?.status === "완료" ? "done" : "todo", sub: kind.command },
            { label: "사후 검증", state: job?.status === "완료" ? "done" : "todo", sub: kind.verify },
          ]}
        />
      </Panel>
      <Split
        side={
          <>
            <Panel title="승인">
              {job ? (
                <>
                  <KV
                    labelWidth={96}
                    items={[
                      ["작업", job.name],
                      ["대상", job.target],
                      ["요청자", job.requester],
                      ["사유", job.detail || "-"],
                      ["승인자", job.approver || "approver-01"],
                      ["상태", <Status kind={statusView[job.status]}>{job.status}</Status>],
                    ]}
                  />
                  <Code>{kind.command}</Code>
                  {job.status === "승인 대기" ? (
                    <>
                      <Note kind="blue">요청자와 승인자는 달라야 합니다. 승인 후에도 실행 직전에 사전 검사를 다시 수행합니다.</Note>
                      <Actions>
                        <Button variant="primary" onClick={() => decide(true)}>
                          승인
                        </Button>
                        <Button onClick={() => decide(false)}>반려</Button>
                      </Actions>
                    </>
                  ) : (
                    <Note kind={job.status === "완료" ? "green" : "gray"}>
                      {job.status === "완료" ? `${job.at}에 실행을 마쳤습니다.` : `${job.at}에 반려되었습니다.`}
                    </Note>
                  )}
                </>
              ) : (
                <Note>아직 요청하지 않은 작업입니다. 위의 버튼으로 요청하면 승인 대기로 올라갑니다.</Note>
              )}
            </Panel>
            <Panel title="승인이 필요한 작업">
              <DataTable
                minWidth={300}
                columns={[
                  { name: "작업", weight: 44 },
                  { name: "위험도", weight: 24 },
                  { name: "승인", weight: 32 },
                ]}
                rows={[
                  ["Host 재부팅", <Tag kind="red">높음</Tag>, "필수"],
                  ["GPU Reset", <Tag kind="red">높음</Tag>, "필수"],
                  ["MIG 모드 · 구성 변경", <Tag kind="red">높음</Tag>, "필수"],
                  ["mdev 삭제", <Tag>보통</Tag>, "필수"],
                  ["벤치마크 실행", <Tag>낮음</Tag>, "없음"],
                ]}
              />
            </Panel>
          </>
        }
      >
        <Panel title="사전 검사">
          <Checklist
            items={[
              { state: "ok", text: "VM 사용 여부", sub: "대상 GPU의 VM 4대 이전 완료 (0대 남음)" },
              { state: "ok", text: "GPU 프로세스", sub: "0건" },
              { state: "ok", text: "vGPU 할당", sub: "활성 vGPU 0개" },
              { state: "ok", text: "Nova 스케줄링 제외", sub: "compute service disabled · 사유 등록됨" },
              { state: "ok", text: "GPU 안전 점검", sub: "다른 GPU 3개 정상, 온도 정상" },
              { state: "ok", text: "DCGM 일시 중지", sub: "GPU 핸들 해제 확인" },
            ]}
          />
          <Actions>
            <Button
              icon="refresh"
              onClick={() => {
                setCheckedAt(now());
                toast("사전 검사를 다시 실행했습니다. 6개 중 6개 통과.");
              }}
            >
              다시 검사
            </Button>
            <span>{`마지막 검사 ${checkedAt}`}</span>
          </Actions>
        </Panel>
        <Panel
          title="작업 요청"
          actions={
            <Button variant="primary" icon="add" onClick={openRequest}>
              작업 요청
            </Button>
          }
        >
          <DataTable
            minWidth={860}
            selected={job ? jobs.indexOf(job) : undefined}
            onSelect={(i) => setPicked(jobs[i].id)}
            columns={[
              { name: "작업", weight: 20 },
              { name: "대상", weight: 20 },
              { name: "요청자", weight: 11 },
              { name: "위험도", weight: 11 },
              { name: "요청 일시", weight: 20 },
              { name: "상태", weight: 18 },
            ]}
            rows={jobs.map((j) => [
              j.name,
              j.target,
              j.requester,
              <Tag kind={j.risk === "높음" ? "red" : "gray"}>{j.risk}</Tag>,
              <Num>{j.at}</Num>,
              <Status kind={statusView[j.status]}>{j.status}</Status>,
            ])}
          />
        </Panel>
      </Split>
    </Page>
  );
}
