// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { Bar, Button, DataTable, Dim, Grid, KV, L, Mono, Note, Page, Panel, Stack, Status, Tiles, toast } from "@/components";
import { useState } from "react";
import { now } from "@/mocks/ops";

export default function PlatformPage() {
  // 목업의 연결 테스트: 성공으로 보고 시각만 갱신한다. 실제로는 Keystone 토큰 발급과 API 서버 호출 결과다.
  const [tested, setTested] = useState<Record<string, string>>({});
  const test = (name: string) => {
    const at = now().slice(11);
    setTested((t) => ({ ...t, [name]: at }));
    toast(`${name} 연결 테스트를 통과했습니다. (${at})`);
  };
  return (
    <Page
      title="플랫폼 연동"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <Tiles
        minWidth={190}
        items={[
          { label: "OpenStack Instance (GPU)", value: "47" },
          { label: "정합성 불일치", value: "7", kind: "warn" },
          { label: "Kubernetes Node (GPU)", value: "4" },
          { label: "GPU 요청 Pod", value: "19" },
          { label: "Pending Pod", value: "2", kind: "warn" },
        ]}
      />
      <Grid minWidth={520}>
        <Stack>
          <Panel
            title="OpenStack 연동"
            actions={
              <>
                <Button onClick={() => test("OpenStack")}>연결 테스트</Button>
              </>
            }
          >
            <KV
              labelWidth={104}
              items={[
                [
                  "Keystone",
                  <>
                    <Mono>https://keystone.internal:5000/v3</Mono>
                  </>,
                ],
                ["계정", "gpu-manager (읽기 전용)"],
                ["Region", "RegionOne"],
                [
                  "연결 상태",
                  <>
                    <Status kind="ok">{`정상 · 마지막 동기화 ${tested.OpenStack ?? "14:05:02"}`}</Status>
                  </>,
                ],
                [
                  "정합성 검사",
                  <>
                    <L to="/reconcile">불일치 7건</L> · 14:00:02
                  </>,
                ],
              ]}
            />
          </Panel>
          <Panel title="Instance와 GPU 연결">
            <DataTable
              minWidth={600}
              columns={[
                { name: "Instance", weight: 21 },
                { name: "Project", weight: 13 },
                { name: "Host", weight: 15 },
                { name: "Flavor", weight: 19 },
                { name: "GPU 리소스", weight: 19 },
                { name: "상태", weight: 13 },
              ]}
              rows={[
                [
                  <>
                    <L to="/workloads?w=train-vit-02">train-vit-02</L>
                  </>,
                  "vision",
                  "gpu-node-01",
                  "g1.mig.2g20",
                  "GPU 0 · 2g.20gb",
                  <>
                    <Status kind="ok">ACTIVE</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/workloads?w=infer-api-01">infer-api-01</L>
                  </>,
                  "serving",
                  "gpu-node-01",
                  "g1.mig.1g10",
                  "GPU 0 · 1g.10gb",
                  <>
                    <Status kind="ok">ACTIVE</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/workloads?w=train-llm-01">train-llm-01</L>
                  </>,
                  "nlp",
                  "gpu-node-03",
                  "g1.vgpu.10c",
                  "GPU 2 · A100-10C",
                  <>
                    <Status kind="bad">ERROR</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/workloads?w=notebook-17">notebook-17</L>
                  </>,
                  "research",
                  "gpu-node-03",
                  "g1.vgpu.10c",
                  "GPU 3 · A100-5C",
                  <>
                    <Status kind="warn">Flavor 불일치</Status>
                  </>,
                ],
                [
                  <>
                    <L to="/workloads?w=hpc-sim-01">hpc-sim-01</L>
                  </>,
                  "hpc",
                  "gpu-node-11",
                  "g1.pt.h200",
                  "GPU 0 · Passthrough",
                  <>
                    <Status kind="ok">ACTIVE</Status>
                  </>,
                ],
              ]}
            />
          </Panel>
          <Panel title="Placement 인벤토리">
            <DataTable
              minWidth={560}
              columns={[
                { name: "Resource Provider", weight: 40 },
                { name: "리소스 클래스", weight: 34 },
                { name: "전체", weight: 13, align: "right" },
                { name: "사용", weight: 13, align: "right" },
              ]}
              rows={[
                [
                  "gpu-node-01_pci_0000_18_00_0",
                  <>
                    <Mono>CUSTOM_MIG_1G_10GB</Mono>
                  </>,
                  "7",
                  "5",
                ],
                [
                  "gpu-node-03_pci_0000_41_00_0",
                  <>
                    <Mono>VGPU</Mono>
                  </>,
                  "4",
                  "4",
                ],
                [
                  "gpu-node-11",
                  <>
                    <Mono>CUSTOM_H200</Mono>
                  </>,
                  "8",
                  "6",
                ],
              ]}
            />
          </Panel>
        </Stack>
        <Stack>
          <Panel
            title="Kubernetes 연동"
            actions={
              <>
                <Button onClick={() => test("Kubernetes")}>연결 테스트</Button>
              </>
            }
          >
            <KV
              labelWidth={104}
              items={[
                ["Cluster", "gpu-k8s-prod (v1.31)"],
                [
                  "GPU Operator",
                  <>
                    <Status kind="ok">v24.9.0 · 정상</Status>
                  </>,
                ],
                [
                  "Device Plugin",
                  <>
                    <Status kind="warn">3 / 4 Ready</Status>
                  </>,
                ],
                [
                  "연결 상태",
                  <>
                    <Status kind="ok">정상 · 마지막 동기화 14:05:10</Status>
                  </>,
                ],
              ]}
            />
          </Panel>
          <Panel title="Node별 GPU">
            <DataTable
              minWidth={600}
              columns={[
                { name: "Node", weight: 22 },
                { name: "Capacity", weight: 12, align: "right" },
                { name: "Allocatable", weight: 13, align: "right" },
                { name: "할당", weight: 22 },
                { name: "Device Plugin", weight: 17 },
                { name: "Driver", weight: 14 },
              ]}
              rows={[
                [
                  "k8s-gpu-01",
                  "8",
                  "8",
                  <>
                    <Bar value={88} label="7 / 8" width={48} />
                  </>,
                  <>
                    <Status kind="ok">Ready</Status>
                  </>,
                  "550.90.07",
                ],
                [
                  "k8s-gpu-02",
                  "8",
                  "8",
                  <>
                    <Bar value={100} label="8 / 8" width={48} />
                  </>,
                  <>
                    <Status kind="ok">Ready</Status>
                  </>,
                  "550.90.07",
                ],
                [
                  "k8s-gpu-03",
                  "8",
                  "8",
                  <>
                    <Bar value={50} label="4 / 8" width={48} />
                  </>,
                  <>
                    <Status kind="ok">Ready</Status>
                  </>,
                  "550.90.07",
                ],
                [
                  "k8s-gpu-04",
                  "8",
                  "0",
                  <>
                    <Bar value={0} label="0 / 0" width={48} />
                  </>,
                  <>
                    <Status kind="bad">CrashLoop</Status>
                  </>,
                  "550.54.15",
                ],
              ]}
            />
          </Panel>
          <Panel title="GPU 요청 Pod">
            <DataTable
              minWidth={600}
              columns={[
                { name: "Namespace / Pod", weight: 34 },
                { name: "Node", weight: 16 },
                { name: "요청", weight: 20 },
                { name: "대기", weight: 10, align: "right" },
                { name: "상태", weight: 20 },
              ]}
              rows={[
                [
                  "ml / trainer-7c9f",
                  "k8s-gpu-01",
                  "nvidia.com/gpu: 4",
                  "",
                  <>
                    <Status kind="ok">Running</Status>
                  </>,
                ],
                [
                  "serving / triton-0",
                  "k8s-gpu-02",
                  "nvidia.com/gpu: 1",
                  "",
                  <>
                    <Status kind="ok">Running</Status>
                  </>,
                ],
                [
                  "ml / sweep-41",
                  <>
                    <Dim>미배정</Dim>
                  </>,
                  "nvidia.com/gpu: 8",
                  "42분",
                  <>
                    <Status kind="warn">Pending</Status>
                  </>,
                ],
                [
                  "research / nb-kim",
                  <>
                    <Dim>미배정</Dim>
                  </>,
                  "nvidia.com/mig-1g.10gb: 1",
                  "6분",
                  <>
                    <Status kind="warn">Pending</Status>
                  </>,
                ],
              ]}
            />
            <Note>sweep-41은 GPU 8개를 한 Node에서 요청합니다. 빈 GPU가 8개인 Node가 없어 대기 중입니다.</Note>
          </Panel>
        </Stack>
      </Grid>
    </Page>
  );
}
