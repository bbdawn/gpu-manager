// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import {
  Actions,
  Bar,
  Button,
  DataTable,
  Dim,
  KV,
  L,
  Mono,
  Note,
  Page,
  Panel,
  RadioGroup,
  Split,
  Status,
  Toolbar,
  Tab,
  TabPanel,
  Plan,
  useAction,
  RowMenu,
} from "@/components";
import { useState } from "react";
import { requestJob } from "@/mocks/ops";

const policies = ["Best Effort", "Equal Share", "Fixed Share"];
const types = ["A100-4C", "A100-5C", "A100-10C", "A100-20C", "A100-40C"];

export default function VgpuPage() {
  const [policy, setPolicy] = useState(1);
  const [profiles, setProfiles] = useState<{ type: string; name: string; fb: string; max: string }[]>([]);
  const [created, setCreated] = useState<{ uuid: string; type: string; gpu: string }[]>([]);
  const [orphan, setOrphan] = useState(true);
  const [rule, setRule] = useState({ max: "4", quota: "8" });
  const [dialog, ask] = useAction();
  const target = "gpu-node-03 · GPU 0-3";
  const requestPolicy = () =>
    ask({
      title: "스케줄러 정책 변경 요청",
      submitLabel: "요청",
      body: <Plan items={[`${target}의 스케줄러 정책을 ${policies[policy]}(으)로 변경`, "실행 중인 vGPU가 있으면 거부", "승인 후 유지보수 작업으로 실행"]} />,
      onConfirm: () => {
        if (policy === 1) return "이미 Equal Share가 적용돼 있습니다. 다른 정책을 골라 주세요.";
        requestJob("vGPU 스케줄러 정책 변경", "gpu-node-03", { approval: true, detail: policies[policy] });
      },
      done: "정책 변경을 요청했습니다. 유지보수 작업에서 승인을 기다립니다.",
    });
  const addProfile = () =>
    ask({
      title: "vGPU Profile 등록",
      submitLabel: "등록",
      fields: [
        { name: "type", label: "vGPU 타입 ID", placeholder: "예: nvidia-474", hint: "Host의 mdev_supported_types에 나오는 이름" },
        { name: "name", label: "이름", placeholder: "예: A100-8C" },
        { name: "fb", label: "프레임버퍼 (MiB)", type: "number", defaultValue: "8192" },
        { name: "max", label: "GPU당 최대", type: "number", defaultValue: "5" },
      ],
      onConfirm: (v) => {
        if (!/^nvidia-\d+$/.test(v.type)) return "타입 ID는 nvidia-474 형식으로 적어 주세요.";
        if (profiles.some((x) => x.type === v.type) || ["nvidia-468"].includes(v.type)) return `${v.type}은(는) 이미 등록돼 있습니다.`;
        setProfiles((list) => [{ type: v.type, name: v.name, fb: v.fb, max: v.max }, ...list]);
      },
      done: "vGPU Profile을 등록했습니다.",
    });
  const createVgpu = () =>
    ask({
      title: "vGPU 생성",
      submitLabel: "생성",
      fields: [
        { name: "type", label: "vGPU 타입", type: "select", options: types, defaultValue: "A100-10C" },
        {
          name: "gpu",
          label: "물리 GPU",
          type: "select",
          options: [0, 1, 2, 3].map((n) => `gpu-node-03 / GPU ${n}`),
          defaultValue: "gpu-node-03 / GPU 1",
          hint: "한 GPU에는 같은 크기의 vGPU만 올라갑니다.",
        },
      ],
      onConfirm: (v) => {
        const hex = () =>
          Math.floor(Math.random() * 0xffff)
            .toString(16)
            .padStart(4, "0");
        setCreated((list) => [{ uuid: `${hex()}…${hex()}`, type: v.type, gpu: v.gpu }, ...list]);
        requestJob("vGPU 생성", v.gpu, { detail: v.type });
      },
      done: "vGPU(mdev)를 생성했습니다. VM에 연결되기 전까지 미연결로 표시됩니다.",
    });
  const removeOrphan = () =>
    ask({
      title: "미연결 vGPU 삭제",
      submitLabel: "삭제",
      confirmText: "1d7e…44aa",
      body: <Plan items={["gpu-node-03 / GPU 1의 mdev 1d7e…44aa 삭제", "libvirt에서 사용 중인 VM이 없는지 다시 확인", "사용 중이면 거부"]} />,
      onConfirm: () => {
        setOrphan(false);
        requestJob("미연결 vGPU 삭제", "gpu-node-03 / GPU 1", { detail: "1d7e…44aa" });
      },
      done: "미연결 vGPU를 삭제했습니다.",
    });
  const editRule = () =>
    ask({
      title: "할당 정책 수정",
      submitLabel: "저장",
      fields: [
        { name: "max", label: "GPU당 최대 vGPU", type: "number", defaultValue: rule.max },
        { name: "quota", label: "프로젝트 상한 (vGPU 개수)", type: "number", defaultValue: rule.quota },
      ],
      onConfirm: (v) => {
        if (Number(v.max) < 1 || Number(v.quota) < 1) return "1 이상의 값을 넣어 주세요.";
        setRule({ max: v.max, quota: v.quota });
      },
      done: "할당 정책을 저장했습니다.",
    });
  return (
    <Page
      title="vGPU · Time-slicing"
      actions={
        <>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      {dialog}
      <Split
        side={
          <>
            <Panel title="Time-slicing 설정">
              <KV
                items={[
                  ["대상", "gpu-node-03 · GPU 0-3"],
                  ["스케줄러 정책", "Equal Share"],
                  ["타임 슬라이스", "2 ms"],
                  ["크기 혼용 모드", "사용 안 함"],
                  [
                    "적용 상태",
                    <>
                      <Status kind="ok">적용됨</Status>
                    </>,
                  ],
                ]}
              />
              <RadioGroup
                legend="스케줄러 정책 변경"
                defaultIndex={1}
                onChange={setPolicy}
                items={[
                  { label: "Best Effort", sub: "유휴 시간을 다른 vGPU가 사용" },
                  { label: "Equal Share", sub: "실행 중인 vGPU 수로 균등 분배" },
                  { label: "Fixed Share", sub: "타입의 최대 vGPU 수 기준으로 고정 분배" },
                ]}
              />
              <Note kind="blue">정책 변경은 해당 GPU에 실행 중인 vGPU가 없을 때만 적용됩니다.</Note>
              <Actions>
                <Button variant="primary" onClick={requestPolicy}>
                  변경 요청
                </Button>
              </Actions>
            </Panel>
          </>
        }
      >
        <TabPanel>
          <Tab
            label="vGPU Profile"
            actions={
              <>
                <Button icon="add" onClick={addProfile}>
                  Profile 등록
                </Button>
              </>
            }
          >
            <DataTable
              minWidth={760}
              columns={[
                { name: "vGPU 타입", weight: 14 },
                { name: "이름", weight: 14 },
                { name: "프레임버퍼", weight: 14, align: "right" },
                { name: "GPU당 최대", weight: 13, align: "right" },
                { name: "생성 가능", weight: 12, align: "right" },
                { name: "리소스 클래스", weight: 33 },
              ]}
              rows={[
                ...profiles.map((x) => [
                  <Mono>{x.type}</Mono>,
                  x.name,
                  `${Number(x.fb).toLocaleString()} MiB`,
                  x.max,
                  x.max,
                  <Mono>{`CUSTOM_VGPU_${x.name.replace(/-/g, "_").toUpperCase()}`}</Mono>,
                ]),
                [
                  <>
                    <Mono>nvidia-468</Mono>
                  </>,
                  "A100-4C",
                  "4,096 MiB",
                  "10",
                  "0",
                  <>
                    <Mono>CUSTOM_VGPU_A100_4C</Mono>
                  </>,
                ],
                [
                  <>
                    <Mono>nvidia-469</Mono>
                  </>,
                  "A100-5C",
                  "5,120 MiB",
                  "8",
                  "0",
                  <>
                    <Mono>CUSTOM_VGPU_A100_5C</Mono>
                  </>,
                ],
                [
                  <>
                    <Mono>nvidia-471</Mono>
                  </>,
                  "A100-10C",
                  "10,240 MiB",
                  "4",
                  "1",
                  <>
                    <Mono>CUSTOM_VGPU_A100_10C</Mono>
                  </>,
                ],
                [
                  <>
                    <Mono>nvidia-472</Mono>
                  </>,
                  "A100-20C",
                  "20,480 MiB",
                  "2",
                  "0",
                  <>
                    <Mono>CUSTOM_VGPU_A100_20C</Mono>
                  </>,
                ],
                [
                  <>
                    <Mono>nvidia-473</Mono>
                  </>,
                  "A100-40C",
                  "40,960 MiB",
                  "1",
                  "0",
                  <>
                    <Mono>CUSTOM_VGPU_A100_40C</Mono>
                  </>,
                ],
              ]}
            />
            <Note>한 GPU에는 같은 크기의 vGPU만 올라갑니다. 첫 vGPU가 생기면 다른 타입의 생성 가능 수가 0이 됩니다.</Note>
          </Tab>
          <Tab
            label="활성 vGPU"
            actions={
              <>
                <Button variant="primary" icon="add" onClick={createVgpu}>
                  vGPU 생성
                </Button>
              </>
            }
          >
            <Toolbar
              placeholder="VM 또는 mdev UUID를 입력해 주세요."
              chips={["전체", "사용 중", "미연결"]}
              match={{ "사용 중": (r) => !r.text.includes("미연결") }}
            />
            <DataTable
              minWidth={900}
              columns={[
                { name: "mdev UUID", weight: 15 },
                { name: "타입", weight: 11 },
                { name: "물리 GPU", weight: 18 },
                { name: "VM", weight: 17 },
                { name: "프레임버퍼 사용", weight: 20 },
                { name: "상태", weight: 11 },
                { name: "작업", weight: 8 },
              ]}
              rows={[
                ...created.map((x) => [
                  <Mono>{x.uuid}</Mono>,
                  x.type,
                  x.gpu,
                  <Dim>없음</Dim>,
                  <Bar value={0} label="0 MiB" width={56} />,
                  <Status kind="off">미연결</Status>,
                  "",
                ]),
                [
                  <>
                    <Mono>5f1c…a91e</Mono>
                  </>,
                  "A100-10C",
                  "gpu-node-03 / GPU 2",
                  <>
                    <L to="/workloads?w=train-llm-01">train-llm-01</L>
                  </>,
                  <>
                    <Bar value={91} label="9,318 MiB" width={56} />
                  </>,
                  <>
                    <Status kind="ok">사용 중</Status>
                  </>,
                  "",
                ],
                [
                  <>
                    <Mono>8b02…77d4</Mono>
                  </>,
                  "A100-10C",
                  "gpu-node-03 / GPU 2",
                  <>
                    <L to="/workloads?w=train-llm-02">train-llm-02</L>
                  </>,
                  <>
                    <Bar value={84} label="8,602 MiB" width={56} />
                  </>,
                  <>
                    <Status kind="ok">사용 중</Status>
                  </>,
                  "",
                ],
                [
                  <>
                    <Mono>c3aa…0e19</Mono>
                  </>,
                  "A100-5C",
                  "gpu-node-03 / GPU 3",
                  <>
                    <L to="/workloads?w=infer-api-03">infer-api-03</L>
                  </>,
                  <>
                    <Bar value={40} label="2,048 MiB" width={56} />
                  </>,
                  <>
                    <Status kind="ok">사용 중</Status>
                  </>,
                  "",
                ],
                [
                  <>
                    <Mono>e944…b5f0</Mono>
                  </>,
                  "A100-5C",
                  "gpu-node-03 / GPU 3",
                  <>
                    <L to="/workloads?w=notebook-17">notebook-17</L>
                  </>,
                  <>
                    <Bar value={0} label="0 MiB" width={56} />
                  </>,
                  <>
                    <Status kind="warn">VM 중지</Status>
                  </>,
                  "",
                ],
                ...(orphan
                  ? [
                      [
                        <>
                          <Mono>1d7e…44aa</Mono>
                        </>,
                        "A100-10C",
                        "gpu-node-03 / GPU 1",
                        <>
                          <Dim>없음</Dim>
                        </>,
                        <>
                          <Bar value={0} label="0 MiB" width={56} />
                        </>,
                        <>
                          <Status kind="bad">미연결</Status>
                        </>,
                        <>
                          <RowMenu label="1d7e…44aa" items={[{ label: "삭제", danger: true, onClick: removeOrphan }]} />
                        </>,
                      ],
                    ]
                  : []),
              ]}
            />
          </Tab>
          <Tab label="Time-slicing 할당">
            <DataTable
              minWidth={280}
              columns={[
                { name: "GPU", weight: 24 },
                { name: "공유 VM", weight: 20, align: "right" },
                { name: "GPU 점유", weight: 56 },
              ]}
              rows={[
                [
                  "GPU 0",
                  "2",
                  <>
                    <Bar value={46} width={72} />
                  </>,
                ],
                [
                  "GPU 1",
                  "3",
                  <>
                    <Bar value={22} width={72} />
                  </>,
                ],
                [
                  "GPU 2",
                  "4",
                  <>
                    <Bar value={87} width={72} />
                  </>,
                ],
                [
                  "GPU 3",
                  "2",
                  <>
                    <Bar value={18} width={72} />
                  </>,
                ],
              ]}
            />
          </Tab>
          <Tab label="할당 정책">
            <KV
              labelWidth={120}
              items={[
                ["기본 방식", "MIG 우선, 미지원 모델은 Time-slicing"],
                ["GPU당 최대 vGPU", rule.max],
                ["프로젝트 상한", `vGPU ${rule.quota}개`],
                ["배치 기준", "같은 NUMA의 GPU 우선"],
              ]}
            />
            <Actions>
              <Button onClick={editRule}>정책 수정</Button>
            </Actions>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
