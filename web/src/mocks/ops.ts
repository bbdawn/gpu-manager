// 화면에서 요청한 작업의 목업 저장소. 유지보수 작업, 작업 이력이 함께 본다.
// 실제로는 서버의 작업 큐와 DB 가 이 자리를 맡는다.
import { useSyncExternalStore } from "react";

export type JobStatus = "승인 대기" | "완료" | "반려";
export type Job = {
  id: string;
  name: string;
  target: string;
  requester: string;
  approver: string;
  risk: "낮음" | "보통" | "높음";
  status: JobStatus;
  at: string;
  detail: string;
  /** 이번 접속에서 요청했거나 판정한 작업. 작업 이력 맨 위에 보여준다. */ touched?: boolean;
};

export let jobs: Job[] = [
  {
    id: "J-1041",
    name: "GPU Reset",
    target: "gpu-node-03 / GPU 2",
    requester: "ops-02",
    approver: "",
    risk: "높음",
    status: "승인 대기",
    at: "2026-12-23 13:52:08",
    detail: "Xid 79 · DR-20261223-001",
  },
  {
    id: "J-1040",
    name: "Orphan mdev 정리",
    target: "gpu-node-21",
    requester: "ops-02",
    approver: "",
    risk: "보통",
    status: "승인 대기",
    at: "2026-12-23 11:05:40",
    detail: "정합성 검사에서 발견한 mdev 3건",
  },
  {
    id: "J-1039",
    name: "MIG 구성 변경",
    target: "gpu-node-01 / GPU 4",
    requester: "ops-01",
    approver: "approver-01",
    risk: "높음",
    status: "완료",
    at: "2026-12-23 10:30:12",
    detail: "MIG 모드 활성화",
  },
  {
    id: "J-1038",
    name: "Host 재부팅",
    target: "gpu-node-12",
    requester: "ops-01",
    approver: "approver-01",
    risk: "높음",
    status: "반려",
    at: "2026-12-22 18:00:00",
    detail: "업무 시간 외 재요청 필요",
  },
];
let next = 1043;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version += 1;
  listeners.forEach((l) => l());
};

export function useOps() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
export function now() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 작업을 접수한다. approval 이 true 면 승인 대기로, 아니면 바로 완료로 기록한다. */
export function requestJob(name: string, target: string, opts: { approval?: boolean; risk?: Job["risk"]; detail?: string } = {}): Job {
  const job: Job = {
    id: `J-${next++}`,
    name,
    target,
    requester: "운영자",
    approver: opts.approval ? "" : "자동",
    risk: opts.risk ?? (opts.approval ? "높음" : "낮음"),
    touched: true,
    status: opts.approval ? "승인 대기" : "완료",
    at: now(),
    detail: opts.detail ?? "",
  };
  jobs = [job, ...jobs];
  changed();
  return job;
}

export function decideJob(id: string, approve: boolean) {
  jobs = jobs.map((j) => (j.id === id ? { ...j, status: approve ? "완료" : "반려", approver: "승인자", at: now(), touched: true } : j));
  changed();
}
