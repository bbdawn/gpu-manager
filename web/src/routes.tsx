import { lazy } from "react";
import { createBrowserRouter } from "react-router";
import AppShell from "@/layout/AppShell";
import { isMock } from "@/api/client";
import NotFoundPage from "@/pages/NotFoundPage";

// 화면마다 따로 내려받는다. 차트가 없는 화면에서는 ECharts 를 받지 않는다.
const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const Component = lazy(load);
  return <Component />;
};

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: "/", element: page(() => import("@/pages/DashboardPage")) },
      { path: "/gpus", element: page(isMock ? () => import("@/pages/GpuListPage") : () => import("@/pages/live/GpuListLivePage")) },
      { path: "/gpus/:gpuId", element: page(() => import("@/pages/GpuDetailPage")) },
      { path: "/allocation", element: page(() => import("@/pages/AllocationPage")) },
      { path: "/mig", element: page(isMock ? () => import("@/pages/MigPage") : () => import("@/pages/live/MigLivePage")) },
      { path: "/vgpu", element: page(() => import("@/pages/VgpuPage")) },
      { path: "/passthrough", element: page(isMock ? () => import("@/pages/PassthroughPage") : () => import("@/pages/live/PassthroughLivePage")) },
      { path: "/reconcile", element: page(isMock ? () => import("@/pages/ReconcilePage") : () => import("@/pages/live/ReconcileLivePage")) },
      { path: "/datacenter", element: page(() => import("@/pages/DatacenterPage")) },
      { path: "/racks/:rackId", element: page(() => import("@/pages/RackDetailPage")) },
      { path: "/hosts", element: page(() => import("@/pages/HostListPage")) },
      { path: "/switches", element: page(() => import("@/pages/SwitchListPage")) },
      { path: "/storage", element: page(() => import("@/pages/StorageListPage")) },
      { path: "/hosts/:hostId", element: page(() => import("@/pages/HostDetailPage")) },
      { path: "/hosts/:hostId/topology", element: page(() => import("@/pages/HostTopologyPage")) },
      { path: "/hosts/:hostId/devices", element: page(() => import("@/pages/HostDevicesPage")) },
      { path: "/config", element: page(() => import("@/pages/HostConfigPage")) },
      { path: "/workloads", element: page(() => import("@/pages/WorkloadsPage")) },
      { path: "/benchmark", element: page(() => import("@/pages/BenchmarkPage")) },
      { path: "/bottleneck", element: page(() => import("@/pages/BottleneckPage")) },
      { path: "/health", element: page(() => import("@/pages/HealthPage")) },
      { path: "/diagnostics", element: page(() => import("@/pages/DiagnosticsPage")) },
      { path: "/alerts", element: page(() => import("@/pages/AlertsPage")) },
      { path: "/maintenance", element: page(() => import("@/pages/MaintenancePage")) },
      { path: "/jobs", element: page(() => import("@/pages/JobsPage")) },
      { path: "/platform", element: page(() => import("@/pages/PlatformPage")) },
      // 실제 서버에 연결된 빌드에서는 layout/live.ts 의 화면들이 gpu-server 의 데이터를 쓴다. 나머지 화면은 아직 예시 데이터다.
      { path: "/nodes", element: page(isMock ? () => import("@/pages/NodesPage") : () => import("@/pages/live/NodesLivePage")) },
      { path: "/nodes/new", element: page(isMock ? () => import("@/pages/NodeRegisterPage") : () => import("@/pages/live/NodeRegisterLivePage")) },
      ...(isMock ? [] : [{ path: "/nodes/:name", element: page(() => import("@/pages/live/NodeInventoryPage")) }]),
      { path: "/profiles", element: page(() => import("@/pages/ProfilesPage")) },
      { path: "/security", element: page(() => import("@/pages/SecurityPage")) },
      { path: "/audit", element: page(() => import("@/pages/AuditPage")) },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
