import { allWorkloads } from "@/mocks/workloads";
// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Bar,
  Button,
  DataTable,
  Dim,
  L,
  Mono,
  Note,
  Page,
  Panel,
  SliceMap,
  Split,
  Status,
  Tag,
  Tiles,
  Toolbar,
  Tab,
  TabPanel,
  Plan,
  useAction,
  HBars,
  RowMenu,
} from "@/components";
import { useState } from "react";
import { totalRemaining, useMig } from "@/mocks/mig";
import { requestJob } from "@/mocks/ops";

const initialReclaims = [
  { vm: "notebook-12", resource: "1g.5gb", host: "gpu-node-02", state: "회수 완료" },
  { vm: "train-llm-00", resource: "A100-10C", host: "gpu-node-03", state: "회수 완료" },
  { vm: "infer-api-09", resource: "1g.5gb", host: "gpu-node-02", state: "회수 대기" },
  { vm: "batch-eval-04", resource: "1g.10gb", host: "gpu-node-01", state: "확인 필요" },
];

export default function AllocationPage() {
  useMig();
  const [reclaims, setReclaims] = useState(initialReclaims);
  const [dialog, ask] = useAction();
  const reclaim = (n: number) => {
    const r = reclaims[n];
    ask({
      title: "리소스 회수",
      submitLabel: "회수",
      confirmText: r.vm,
      body: (
        <Plan items={[`${r.host}에서 ${r.vm}이(가) 쓰던 ${r.resource}의 mdev 삭제`, "VM이 삭제된 상태인지 OpenStack에서 다시 확인", "VM이 남아 있으면 거부"]} />
      ),
      onConfirm: () => {
        setReclaims((list) => list.map((x, i) => (i === n ? { ...x, state: "회수 완료" } : x)));
        requestJob("리소스 회수", r.host, { detail: `${r.vm} · ${r.resource}` });
      },
      done: `${r.vm}의 ${r.resource}을(를) 회수했습니다.`,
    });
  };
  const all = allWorkloads();
  const byProject = [...new Set(all.map((w) => w.project))]
    .map((project) => {
      const list = all.filter((w) => w.project === project);
      return { project, count: list.length, util: Math.round(list.reduce((n, w) => n + w.util, 0) / list.length) };
    })
    .sort((a, b) => b.count - a.count);
  return (
    <Page
      title="할당 현황"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      <Tiles
        items={[
          { label: "할당 단위 전체", value: "236" },
          { label: "할당", value: "155" },
          { label: "잔여", value: "81", kind: "ok" },
          { label: "회수 대기", value: "4", kind: "warn" },
          { label: "매핑 불일치", value: "3", kind: "bad" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title="프로젝트별 Workload">
              <HBars
                label="프로젝트별 Workload 수"
                max={Math.max(...byProject.map((x) => x.count))}
                items={byProject.map((x) => ({ label: x.project, value: x.count, text: `${x.count}개 · 평균 사용률 ${x.util}%` }))}
              />
              <Note>Workload · VM 화면의 목록을 프로젝트로 묶은 값입니다.</Note>
            </Panel>
            <Panel title="생성 가능 용량">
              <DataTable
                minWidth={300}
                columns={[
                  { name: "리소스", weight: 46 },
                  { name: "전체", weight: 18, align: "right" },
                  { name: "할당", weight: 18, align: "right" },
                  { name: "잔여", weight: 18, align: "right" },
                ]}
                rows={[
                  // MIG 행은 MIG 화면과 같은 저장소에서 계산한다. 나머지는 예시 값이다.
                  ...totalRemaining().map(({ profile, total, free }) => [`${profile.name} (H100)`, String(total), String(total - free), String(free)]),
                  ["MIG 1g.5gb (A100)", "112", "66", "46"],
                  ["vGPU A100-10C", "16", "12", "4"],
                  ["Passthrough H200", "16", "12", "4"],
                ]}
              />
              <Note>잔여는 현재 슬라이스 배치에서 실제로 만들 수 있는 수입니다. 단편화로 못 만드는 조합은 제외합니다.</Note>
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab label="물리 GPU별 할당">
            <Toolbar
              placeholder="Host 또는 VM을 입력해 주세요."
              chips={["전체", "잔여 있음", "회수 대기"]}
              match={{ "잔여 있음": (r) => !r.text.trimEnd().endsWith("없음") }}
            />
            <DataTable
              minWidth={760}
              columns={[
                { name: "Host / GPU", weight: 20 },
                { name: "모드", weight: 12 },
                { name: "할당", weight: 26 },
                { name: "VM", weight: 8, align: "right" },
                { name: "추가 할당 가능", weight: 34 },
              ]}
              rows={[
                [
                  <>
                    <L to="/gpus/gpu-node-01-0">gpu-node-01 / GPU 0</L>
                  </>,
                  <>
                    <Tag kind="blue">MIG</Tag>
                  </>,
                  <>
                    <SliceMap
                      cells={[
                        [2, "used"],
                        [2, "used"],
                        [1, "used"],
                        [2, "free"],
                      ]}
                    />
                  </>,
                  "3",
                  "1g.10gb × 2 또는 2g.20gb × 1",
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-01-5">gpu-node-01 / GPU 5</L>
                  </>,
                  <>
                    <Tag kind="blue">MIG</Tag>
                  </>,
                  <>
                    <SliceMap
                      cells={[
                        [1, "used"],
                        [1, "used"],
                        [5, "free"],
                      ]}
                    />
                  </>,
                  "2",
                  "1g.10gb × 5, 3g.40gb × 1",
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-02-3">gpu-node-02 / GPU 3</L>
                  </>,
                  <>
                    <Tag kind="blue">MIG</Tag>
                  </>,
                  <>
                    <SliceMap
                      cells={[
                        [4, "used"],
                        [3, "used"],
                      ]}
                    />
                  </>,
                  "2",
                  <>
                    <Dim>없음</Dim>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-03-1">gpu-node-03 / GPU 1</L>
                  </>,
                  <>
                    <Tag kind="blue">vGPU</Tag>
                  </>,
                  <>
                    <Bar value={75} label="3 / 4 vGPU" />
                  </>,
                  "3",
                  "A100-10C × 1",
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-03-2">gpu-node-03 / GPU 2</L>
                  </>,
                  <>
                    <Tag kind="blue">vGPU</Tag>
                  </>,
                  <>
                    <Bar value={100} label="4 / 4 vGPU" />
                  </>,
                  "4",
                  <>
                    <Dim>없음</Dim>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-11-0">gpu-node-11 / GPU 0</L>
                  </>,
                  <>
                    <Tag>Passthrough</Tag>
                  </>,
                  <>
                    <Bar value={100} label="전체 할당" />
                  </>,
                  "1",
                  <>
                    <Dim>없음</Dim>
                  </>,
                ],
                [
                  <>
                    <L to="/gpus/gpu-node-21-4">gpu-node-21 / GPU 4</L>
                  </>,
                  <>
                    <Tag kind="blue">MIG</Tag>
                  </>,
                  <>
                    <SliceMap
                      cells={[
                        [1, "used"],
                        [1, "warn"],
                        [5, "free"],
                      ]}
                    />
                  </>,
                  "1",
                  "1g.5gb × 5 (회수 대기 1 제외)",
                ],
              ]}
            />
          </Tab>
          <Tab
            label="리소스 매핑"
            actions={
              <>
                <Button to="/reconcile">정합성 검사</Button>
              </>
            }
          >
            <DataTable
              minWidth={860}
              columns={[
                { name: "물리 GPU", weight: 17 },
                { name: "PCI Bus ID", weight: 14 },
                { name: "리소스", weight: 17 },
                { name: "libvirt VM", weight: 18 },
                { name: "OpenStack Instance", weight: 18 },
                { name: "매핑 상태", weight: 16 },
              ]}
              rows={[
                [
                  "gpu-node-01 / GPU 0",
                  <>
                    <Mono>0000:18:00.0</Mono>
                  </>,
                  "MIG 2g.20gb · GI 3",
                  "instance-000007f1",
                  <>
                    <L to="/workloads?w=train-vit-02">train-vit-02</L>
                  </>,
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  "gpu-node-01 / GPU 0",
                  <>
                    <Mono>0000:18:00.0</Mono>
                  </>,
                  "MIG 1g.10gb · GI 9",
                  "instance-00000803",
                  <>
                    <L to="/workloads?w=infer-api-01">infer-api-01</L>
                  </>,
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  "gpu-node-11 / GPU 0",
                  <>
                    <Mono>0000:19:00.0</Mono>
                  </>,
                  "PCI Passthrough",
                  "instance-0000081e",
                  <>
                    <L to="/workloads?w=hpc-sim-01">hpc-sim-01</L>
                  </>,
                  <>
                    <Status kind="ok">일치</Status>
                  </>,
                ],
                [
                  "gpu-node-21 / GPU 4",
                  <>
                    <Mono>0000:81:00.0</Mono>
                  </>,
                  "MIG 1g.5gb · GI 11",
                  <>
                    <Dim>없음</Dim>
                  </>,
                  <>
                    <Dim>없음</Dim>
                  </>,
                  <>
                    <Status kind="bad">Orphan mdev</Status>
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="리소스 회수">
            <DataTable
              minWidth={420}
              columns={[
                { name: "VM", weight: 26 },
                { name: "리소스", weight: 22 },
                { name: "회수 상태", weight: 38 },
                { name: "작업", weight: 14 },
              ]}
              rows={reclaims.map((r, n) => [
                r.vm,
                r.resource,
                <Status kind={r.state === "회수 완료" ? "ok" : r.state === "회수 대기" ? "warn" : "bad"}>{r.state}</Status>,
                <RowMenu
                  label={r.vm}
                  items={[{ label: "회수 실행", danger: true, onClick: () => reclaim(n), disabled: r.state === "회수 완료" ? "회수 끝남" : false }]}
                />,
              ])}
            />
            <Note>VM 삭제 후 10분이 지나도 mdev가 남아 있으면 「확인 필요」로 표시합니다.</Note>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
