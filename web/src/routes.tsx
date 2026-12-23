import { lazy } from "react";
import { createBrowserRouter } from "react-router";
import AppShell from "@/layout/AppShell";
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
      { path: "/gpus", element: page(() => import("@/pages/GpuListPage")) },
      { path: "/gpus/:gpuId", element: page(() => import("@/pages/GpuDetailPage")) },
      { path: "/allocation", element: page(() => import("@/pages/AllocationPage")) },
      { path: "/mig", element: page(() => import("@/pages/MigPage")) },
      { path: "/vgpu", element: page(() => import("@/pages/VgpuPage")) },
      { path: "/passthrough", element: page(() => import("@/pages/PassthroughPage")) },
      { path: "/reconcile", element: page(() => import("@/pages/ReconcilePage")) },
      { path: "/datacenter", element: page(() => import("@/pages/DatacenterPage")) },
      { path: "/racks/:rackId", element: page(() => import("@/pages/RackDetailPage")) },
      { path: "/hosts", element: page(() => import("@/pages/HostListPage")) },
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
      { path: "/nodes", element: page(() => import("@/pages/NodesPage")) },
      { path: "/nodes/new", element: page(() => import("@/pages/NodeRegisterPage")) },
      { path: "/profiles", element: page(() => import("@/pages/ProfilesPage")) },
      { path: "/security", element: page(() => import("@/pages/SecurityPage")) },
      { path: "/audit", element: page(() => import("@/pages/AuditPage")) },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
