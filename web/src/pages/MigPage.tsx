// MIG 구성은 목업 저장소(mocks/mig)를 읽고 바꾼다. 실제로는 Host 의 NVML 이 이 자리를 맡는다.
import { useState } from "react";
import {
  Actions,
  Button,
  DataTable,
  Dim,
  HostSelect,
  KV,
  L,
  Mono,
  Note,
  Num,
  Page,
  Panel,
  Plan,
  RadioCards,
  SliceMap,
  Split,
  Status,
  toast,
  useAction,
} from "@/components";
import { hosts } from "@/mocks/infra";
import { createInstance, deleteInstance, freeStarts, migHosts, profiles, remaining, sliceCells, toggleMode, useMig, type MigGpu } from "@/mocks/mig";
import { requestJob } from "@/mocks/ops";

const modeView = (g: MigGpu) =>
  g.mode === "on" ? (
    <Status kind="ok">활성</Status>
  ) : g.mode === "pending" ? (
    <Status kind="warn">활성 예정 (재부팅 필요)</Status>
  ) : (
    <Status kind="off">비활성</Status>
  );
const short = (name: string) => name.replace("MIG ", "");

export default function MigPage() {
  useMig();
  const hostNames = Object.keys(migHosts);
  const [host, setHost] = useState(hostNames[0]);
  const [gpuIndex, setGpuIndex] = useState(0);
  const [profileIndex, setProfileIndex] = useState(0);
  const [dialog, ask] = useAction();
  const gpus = migHosts[host];
  const gpu = gpus[gpuIndex];
  const model = hosts.find((h) => h.name === host)?.gpuModel ?? "H100 80GB";
  const profile = profiles[profileIndex];
  const starts = freeStarts(gpu, profile);
  const label = `${host} / GPU ${gpuIndex}`;

  const pickHost = (name: string) => {
    setHost(name);
    setGpuIndex(0);
  };
  const create = () =>
    ask({
      title: "MIG Instance 생성",
      submitLabel: "생성",
      body: (
        <Plan
          items={[
            `${host}의 GPU ${gpuIndex}에 GPU instance 생성 (${profile.name}, Profile ID ${profile.id})`,
            `위치: 슬라이스 ${starts[0]}${profile.size > 1 ? `–${starts[0] + profile.size - 1}` : ""}`,
            "GI 전체를 쓰는 기본 compute instance 생성",
            "CI 생성에 실패하면 GI를 되돌림",
          ]}
        />
      ),
      onConfirm: () => {
        const made = createInstance(host, gpuIndex, profile.name);
        if (typeof made === "string") return made;
        requestJob("MIG Instance 생성", label, { detail: `${profile.name} · GI ${made.gi}` });
        toast(`${label}에 ${profile.name}을(를) 생성했습니다. GI ${made.gi} · CI ${made.ci} · 슬라이스 ${made.start}`);
      },
    });
  const remove = (gi: number, name: string) =>
    ask({
      title: "MIG Instance 삭제",
      submitLabel: "삭제",
      body: <Plan items={[`${label}의 compute instance 삭제 (GI ${gi} · CI 0)`, `GPU instance 삭제 (GI ${gi}, ${name})`]} />,
      onConfirm: () => {
        const rejected = deleteInstance(host, gpuIndex, gi);
        if (rejected) return rejected;
        requestJob("MIG Instance 삭제", label, { detail: `${name} · GI ${gi}` });
      },
      done: `${label}의 GI ${gi}을(를) 삭제했습니다.`,
    });
  const changeMode = () =>
    ask({
      title: "MIG 모드 변경",
      submitLabel: "변경",
      body: (
        <Plan
          items={[
            `${label}의 MIG 모드를 ${gpu.mode === "on" ? "끔" : gpu.mode === "off" ? "켬 (재부팅 또는 GPU Reset 후 적용)" : "켜지 않고 되돌림"}`,
            "Instance가 남아 있으면 거부",
          ]}
        />
      ),
      onConfirm: () => {
        const rejected = toggleMode(host, gpuIndex);
        if (rejected) return rejected;
        requestJob("MIG 구성 변경", label, { detail: "MIG 모드 변경" });
      },
      done: `${label}의 MIG 모드 변경을 기록했습니다.`,
    });

  return (
    <Page title="MIG" actions={<Button icon="refresh">새로 고침</Button>}>
      {dialog}
      <Split
        side={
          <>
            <Panel title="MIG Instance 생성">
              <KV
                labelWidth={72}
                items={[
                  ["Host", host],
                  ["GPU", `GPU ${gpuIndex} (${model})`],
                ]}
              />
              {gpu.mode === "on" ? (
                <>
                  <RadioCards
                    key={`${host}-${gpuIndex}`}
                    legend="Profile"
                    defaultIndex={profileIndex}
                    onChange={setProfileIndex}
                    items={profiles.map((p) => ({ label: p.name, meta: `잔여 ${remaining(gpu, p)}`, disabled: remaining(gpu, p) === 0 }))}
                  />
                  <KV
                    labelWidth={124}
                    items={[
                      [
                        "생성 위치",
                        starts.length ? `슬라이스 ${starts[0]}${profile.size > 1 ? `–${starts[0] + profile.size - 1}` : ""} (자동 선택)` : "놓을 자리 없음",
                      ],
                      ["Compute Instance", "기본 CI 1개 (GI 전체)"],
                    ]}
                  />
                  <Note kind="blue">{`GPU ${gpuIndex}에만 생성합니다. CI 생성에 실패하면 GI를 되돌립니다.`}</Note>
                  <Actions>
                    {starts.length ? (
                      <Button variant="primary" onClick={create}>
                        생성
                      </Button>
                    ) : (
                      <Dim>{`${profile.name}을(를) 놓을 빈 슬라이스가 없습니다.`}</Dim>
                    )}
                  </Actions>
                </>
              ) : (
                <Note>
                  {gpu.mode === "pending"
                    ? "MIG 모드가 재부팅 후 켜집니다. 그 뒤에 Instance를 만들 수 있습니다."
                    : "MIG 모드가 꺼진 GPU입니다. [MIG 모드 변경]으로 먼저 켜 주세요."}
                </Note>
              )}
            </Panel>
            <Panel title="Profile 구성">
              <DataTable
                minWidth={300}
                columns={[
                  { name: "Profile", weight: 40 },
                  { name: "ID", weight: 14, align: "right" },
                  { name: "메모리", weight: 24, align: "right" },
                  { name: "잔여 / 전체", weight: 22, align: "right" },
                ]}
                rows={profiles.map((p) => [p.name, String(p.id), p.memory, `${remaining(gpu, p)} / ${p.starts.length === 7 ? 7 : p.starts.length}`])}
              />
            </Panel>
          </>
        }
      >
        <Panel
          title={`${host} MIG 구성`}
          actions={
            <>
              <HostSelect options={hostNames} value={host} onChange={pickHost} />
              <Button onClick={changeMode}>MIG 모드 변경</Button>
            </>
          }
        >
          <DataTable
            minWidth={760}
            selected={gpuIndex}
            onSelect={setGpuIndex}
            columns={[
              { name: "GPU", weight: 10 },
              { name: "MIG 모드", weight: 16 },
              { name: "슬라이스 배치", weight: 28 },
              { name: "Instance", weight: 10, align: "right" },
              { name: "추가 생성 가능", weight: 36 },
            ]}
            rows={gpus.map((g, i) => {
              const can = profiles.map((p) => [p, remaining(g, p)] as const).filter(([, n]) => n > 0);
              return [
                `GPU ${i}`,
                modeView(g),
                g.mode === "off" ? <Dim>MIG 미사용</Dim> : <SliceMap cells={sliceCells(g)} />,
                String(g.instances.length),
                g.mode === "pending" ? <Dim>모드 전환 후 가능</Dim> : can.length ? can.map(([p, n]) => `${short(p.name)} × ${n}`).join(", ") : <Dim>없음</Dim>,
              ];
            })}
          />
        </Panel>
        <Panel title={`GPU ${gpuIndex} MIG Instance`}>
          <DataTable
            minWidth={820}
            columns={[
              { name: "GI", weight: 7, align: "right" },
              { name: "CI", weight: 7, align: "right" },
              { name: "Profile", weight: 16 },
              { name: "위치", weight: 9 },
              { name: "mdev UUID", weight: 16 },
              { name: "OpenStack VM", weight: 19 },
              { name: "상태", weight: 14 },
              { name: "작업", weight: 12 },
            ]}
            rows={[...gpu.instances]
              .sort((a, b) => a.start - b.start)
              .map((i) => [
                <Num>{i.gi}</Num>,
                <Num>{i.ci}</Num>,
                i.profile,
                <Num>{`${i.start}:${i.size}`}</Num>,
                i.uuid ? <Mono>{i.uuid}</Mono> : <Dim>없음</Dim>,
                i.vm ? <L to={`/workloads?w=${encodeURIComponent(i.vm)}`}>{i.vm}</L> : <Dim>없음</Dim>,
                i.vm ? <Status kind="ok">사용 중</Status> : <Status kind="off">미할당</Status>,
                i.vm ? (
                  <Dim>삭제 불가</Dim>
                ) : (
                  <Button danger onClick={() => remove(i.gi, i.profile)}>
                    삭제
                  </Button>
                ),
              ])}
          />
        </Panel>
      </Split>
    </Page>
  );
}
