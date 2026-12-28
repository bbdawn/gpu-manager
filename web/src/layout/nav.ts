import type { IconName } from "@/components/icons";

/** also: 이 항목에 속하는 다른 경로(예: Rack 상세는 데이터센터 메뉴에 속한다). */
export type NavItem = { to: string; label: string; also?: string[] };
export type NavGroup = { label: string; icon: IconName; items: NavItem[] };

/** 왼쪽 메뉴. 항목이 하나인 그룹은 바로 이동하는 링크로 그린다. */
export const nav: NavGroup[] = [
  { label: "개요", icon: "summarize", items: [{ to: "/", label: "개요" }] },
  {
    label: "인프라",
    icon: "dns",
    items: [
      { to: "/datacenter", label: "데이터센터 · Rack", also: ["/racks"] },
      { to: "/hosts", label: "Host" },
      { to: "/switches", label: "스위치" },
      { to: "/storage", label: "스토리지" },
      { to: "/config", label: "구성 · Drift" },
    ],
  },
  {
    label: "GPU 자원",
    icon: "memory_alt",
    items: [
      { to: "/gpus", label: "GPU 목록" },
      { to: "/allocation", label: "할당 현황" },
      { to: "/workloads", label: "Workload · VM" },
    ],
  },
  {
    label: "가상화",
    icon: "layers",
    items: [
      { to: "/passthrough", label: "Passthrough" },
      { to: "/vgpu", label: "vGPU · Time-slicing" },
      { to: "/mig", label: "MIG" },
      { to: "/reconcile", label: "정합성" },
    ],
  },
  {
    label: "성능",
    icon: "speed",
    items: [
      { to: "/benchmark", label: "벤치마크" },
      { to: "/bottleneck", label: "병목 분석" },
    ],
  },
  {
    label: "상태 · 진단",
    icon: "monitor_heart",
    items: [
      { to: "/health", label: "Health" },
      { to: "/diagnostics", label: "진단 리포트" },
      { to: "/alerts", label: "모니터링 · 알림" },
    ],
  },
  {
    label: "운영",
    icon: "engineering",
    items: [
      { to: "/maintenance", label: "유지보수 작업" },
      { to: "/jobs", label: "작업 이력" },
    ],
  },
  {
    label: "연동 · 보안",
    icon: "shield",
    items: [
      { to: "/platform", label: "플랫폼 연동" },
      { to: "/nodes", label: "노드 접속" },
      { to: "/profiles", label: "접속 프로필" },
      { to: "/security", label: "사용자 · 권한" },
      { to: "/audit", label: "감사 로그" },
    ],
  },
];

/** 현재 경로가 메뉴 항목에 속하는지. 하위 경로(/gpus/…)도 같은 항목으로 본다. */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.to === "/") return pathname === "/";
  return [item.to, ...(item.also ?? [])].some((base) => pathname === base || pathname.startsWith(base + "/"));
}
