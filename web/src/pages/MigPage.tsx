// MIG 구성은 목업 저장소(mocks/mig)를 읽고 바꾼다. 실제로는 Host 의 NVML 이 이 자리를 맡는다.
import { useState } from "react";
import {
  Dialog,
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
  RowMenu,
  SubTitle,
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
  // 생성 창의 대상. 표에서 누른 행의 GPU 로 고정되고, 창 안에서는 바꿀 수 없다.
  const [creating, setCreating] = useState<number | null>(null);
  const [dialog, ask] = useAction();
  const gpus = migHosts[host];
  const gpu = gpus[gpuIndex];
  const model = hosts.find((h) => h.name === host)?.gpuModel ?? "H100 80GB";
  const label = `${host} / GPU ${gpuIndex}`;

  const pickHost = (name: string) => {
    setHost(name);
    setGpuIndex(0);
  };
  const remove = (gi: number, name: string) =>
    ask({
      title: "MIG Instance 삭제",
      submitLabel: "삭제",
      confirmText: `GI ${gi}`,
      body: <Plan items={[`${label}의 compute instance 삭제 (GI ${gi} · CI 0)`, `GPU instance 삭제 (GI ${gi}, ${name})`]} />,
      onConfirm: () => {
        const rejected = deleteInstance(host, gpuIndex, gi);
        if (rejected) return rejected;
        requestJob("MIG Instance 삭제", label, { detail: `${name} · GI ${gi}` });
      },
      done: `${label}의 GI ${gi}을(를) 삭제했습니다.`,
    });
  const changeMode = (index: number) => {
    const g = gpus[index];
    const target = `${host} / GPU ${index}`;
    return ask({
      title: "MIG 모드 변경",
      submitLabel: "변경",
      body: (
        <Plan
          items={[
            `${target}의 MIG 모드를 ${g.mode === "on" ? "끔" : g.mode === "off" ? "켬 (재부팅 또는 GPU Reset 후 적용)" : "켜지 않고 되돌림"}`,
            "Instance가 남아 있으면 거부",
          ]}
        />
      ),
      onConfirm: () => {
        const rejected = toggleMode(host, index);
        if (rejected) return rejected;
        requestJob("MIG 구성 변경", target, { detail: "MIG 모드 변경" });
      },
      done: `${target}의 MIG 모드 변경을 기록했습니다.`,
    });
  };

  return (
    <Page title="MIG" actions={<Button icon="refresh">새로 고침</Button>}>
      {dialog}
      {creating !== null && <MigCreateForm key={`${host}-${creating}`} host={host} gpuIndex={creating} model={model} onClose={() => setCreating(null)} />}
      <Split
        side={
          <>
            <Panel title={`GPU ${gpuIndex} Profile 구성`}>
              <KV
                labelWidth={72}
                items={[
                  ["Host", host],
                  ["모델", model],
                ]}
              />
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
            </>
          }
        >
          <DataTable
            minWidth={780}
            selected={gpuIndex}
            onSelect={setGpuIndex}
            columns={[
              { name: "GPU", weight: 9 },
              { name: "MIG 모드", weight: 17 },
              { name: "슬라이스 배치", weight: 26 },
              { name: "Instance", weight: 9, align: "right" },
              { name: "추가 생성 가능", weight: 31 },
              { name: "작업", weight: 8 },
            ]}
            rows={gpus.map((g, i) => {
              const can = profiles.map((p) => [p, remaining(g, p)] as const).filter(([, n]) => n > 0);
              return [
                `GPU ${i}`,
                modeView(g),
                g.mode === "off" ? <Dim>MIG 미사용</Dim> : <SliceMap cells={sliceCells(g)} />,
                String(g.instances.length),
                g.mode === "pending" ? <Dim>모드 전환 후 가능</Dim> : can.length ? can.map(([p, n]) => `${short(p.name)} × ${n}`).join(", ") : <Dim>없음</Dim>,
                <RowMenu
                  label={`${host} GPU ${i}`}
                  items={[
                    {
                      label: "Instance 생성",
                      onClick: () => setCreating(i),
                      disabled: g.mode === "off" ? "MIG 꺼짐" : g.mode === "pending" ? "모드 전환 후 가능" : can.length === 0 ? "빈 슬라이스 없음" : false,
                    },
                    {
                      label: g.mode === "on" ? "MIG 끄기" : g.mode === "off" ? "MIG 켜기" : "MIG 전환 취소",
                      onClick: () => changeMode(i),
                      disabled: g.mode === "on" && g.instances.length > 0 ? "Instance 있음" : false,
                    },
                  ]}
                />,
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
              { name: "OpenStack VM", weight: 21 },
              { name: "상태", weight: 16 },
              { name: "작업", weight: 8 },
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
                <RowMenu
                  label={`GI ${i.gi}`}
                  items={[{ label: "삭제", danger: true, onClick: () => remove(i.gi, i.profile), disabled: i.vm ? "VM 사용 중" : false }]}
                />,
              ])}
          />
        </Panel>
      </Split>
    </Page>
  );
}

/**
 * MIG Instance 생성 창. 대상 Host 와 GPU 는 표에서 누른 행으로 고정돼 있어, 다른 GPU 를 고른 채 만드는 실수를 막는다.
 * 실행될 내용을 창 안에서 보여주므로 [생성]이 곧 확인이다.
 */
function MigCreateForm({ host, gpuIndex, model, onClose }: { host: string; gpuIndex: number; model: string; onClose: () => void }) {
  useMig();
  const gpu = migHosts[host][gpuIndex];
  const first = Math.max(
    profiles.findIndex((p) => remaining(gpu, p) > 0),
    0,
  );
  const [profileIndex, setProfileIndex] = useState(first);
  const [error, setError] = useState<string | null>(null);
  const profile = profiles[profileIndex];
  const starts = freeStarts(gpu, profile);
  const label = `${host} / GPU ${gpuIndex}`;
  const where = starts.length ? `슬라이스 ${starts[0]}${profile.size > 1 ? `–${starts[0] + profile.size - 1}` : ""}` : null;
  return (
    <Dialog
      open
      title="MIG Instance 생성"
      submitLabel="생성"
      error={error}
      onClose={onClose}
      onSubmit={() => {
        if (!where) return setError(`${profile.name}을(를) 놓을 빈 슬라이스가 없습니다.`);
        const made = createInstance(host, gpuIndex, profile.name);
        if (typeof made === "string") return setError(made);
        requestJob("MIG Instance 생성", label, { detail: `${profile.name} · GI ${made.gi}` });
        toast(`${label}에 ${profile.name}을(를) 생성했습니다. GI ${made.gi} · CI ${made.ci} · 슬라이스 ${made.start}`);
        onClose();
      }}
    >
      <SubTitle>대상</SubTitle>
      <KV
        labelWidth={96}
        items={[
          ["Host", host],
          ["GPU", `GPU ${gpuIndex} (${model})`],
          ["현재 배치", <SliceMap cells={sliceCells(gpu)} />],
          ["Instance", `${gpu.instances.length}개`],
        ]}
      />
      <RadioCards
        legend="Profile"
        defaultIndex={first}
        onChange={(i) => {
          setProfileIndex(i);
          setError(null);
        }}
        items={profiles.map((p) => ({ label: p.name, meta: `${p.memory} · 잔여 ${remaining(gpu, p)}`, disabled: remaining(gpu, p) === 0 }))}
      />
      <SubTitle>실행할 내용</SubTitle>
      {where ? (
        <Plan
          items={[
            `${host}의 GPU ${gpuIndex}에 GPU instance 생성 (${profile.name}, Profile ID ${profile.id})`,
            `위치: ${where} (자동 선택)`,
            "GI 전체를 쓰는 기본 compute instance 1개 생성",
            "CI 생성에 실패하면 GI를 되돌림",
          ]}
        />
      ) : (
        <Note>{`${profile.name}을(를) 놓을 빈 슬라이스가 없습니다. 다른 Profile을 골라 주세요.`}</Note>
      )}
    </Dialog>
  );
}
