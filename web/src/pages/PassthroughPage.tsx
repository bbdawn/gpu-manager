// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import { useState } from "react";
import {
  Actions,
  Button,
  Checklist,
  Code,
  DataTable,
  Dim,
  KV,
  L,
  Mono,
  Note,
  Page,
  RowMenu,
  Plan,
  Panel,
  Split,
  Status,
  Tag,
  Tiles,
  Toolbar,
  useAction,
  toast,
  Tab,
  TabPanel,
} from "@/components";
import { requestJob } from "@/mocks/ops";
import { devices as initial, type Device } from "@/mocks/passthrough";

/** Passthrough: GPU 를 통째로 VM 에 넘기는 방식. 바인딩, IOMMU 그룹, VM 연결, Nova 설정을 다룬다. */
export default function PassthroughPage() {
  const [devices, setDevices] = useState(initial);
  const [picked, setPicked] = useState(5);
  const [dialog, ask] = useAction();
  const d = devices[picked];
  const target = `${d.host} / ${d.gpu}`;
  const vmLink = (vm: string) => <L to={`/workloads?w=${encodeURIComponent(vm)}`}>{vm}</L>;
  // 대상은 누른 행으로 정한다. 선택된 행과 다른 GPU 를 전환하는 실수를 막는다.
  const rebind = (index: number) => {
    const d = devices[index];
    const target = `${d.host} / ${d.gpu}`;
    const to = d.driver === "vfio-pci" ? "nvidia" : "vfio-pci";
    ask({
      title: `${to}로 바인딩 전환`,
      submitLabel: "전환",
      body: <Plan items={[`${target} (${d.pci})을(를) ${d.driver}에서 분리`, `${to} 드라이버에 바인딩`, "연결된 VM이 있으면 거부"]} />,
      onConfirm: () => {
        if (d.vm) return `VM ${d.vm}이(가) 사용 중이라 전환할 수 없습니다.`;
        setDevices((list) =>
          list.map((x, i) =>
            i === index
              ? { ...x, driver: to, state: to === "vfio-pci" ? (x.alone ? ["info", "가용"] : ["bad", "IOMMU 그룹 공유"]) : ["warn", "vfio-pci 미바인딩"] }
              : x,
          ),
        );
        requestJob("Passthrough 바인딩 전환", target, { detail: `${d.driver} → ${to}` });
        toast(`${target}을(를) ${to}에 바인딩했습니다.`);
      },
    });
  };
  const count = (f: (d: Device) => boolean) => String(devices.filter(f).length);

  return (
    <Page title="Passthrough" actions={<Button icon="refresh">새로 고침</Button>}>
      {dialog}
      <Tiles
        items={[
          { label: "Passthrough GPU", value: "16", sub: "Host 2대" },
          { label: "VM 사용 중", value: "11", kind: "ok" },
          { label: "가용", value: "3" },
          { label: "vfio-pci 미바인딩", value: "1", kind: "warn" },
          { label: "IOMMU 그룹 문제", value: "1", kind: "bad" },
          { label: "Nova 설정 불일치", value: "0", kind: "ok" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title={`${d.host} / ${d.gpu}`}>
              <KV
                labelWidth={112}
                items={[
                  ["모델", `NVIDIA ${d.model}`],
                  ["PCI 주소", <Mono>{d.pci}</Mono>],
                  ["Vendor : Product", <Mono>{d.product}</Mono>],
                  ["커널 드라이버", d.driver === "vfio-pci" ? <Mono>vfio-pci</Mono> : <Status kind="warn">nvidia (Host 사용)</Status>],
                  ["IOMMU 그룹", d.alone ? `${d.iommu} (단독)` : <Status kind="bad">{`${d.iommu} (다른 장치와 공유)`}</Status>],
                  ["연결 VM", d.vm ? vmLink(d.vm) : <Dim>없음</Dim>],
                ]}
              />
              <Checklist
                items={[
                  { state: "ok", text: "IOMMU 활성화", sub: "intel_iommu=on iommu=pt" },
                  { state: "ok", text: "nouveau 차단" },
                  {
                    state: d.driver === "vfio-pci" ? "ok" : "bad",
                    text: "vfio-pci 바인딩",
                    sub: d.driver === "vfio-pci" ? undefined : "현재 nvidia 드라이버에 묶여 있습니다.",
                  },
                  { state: d.alone ? "ok" : "bad", text: "IOMMU 그룹 단독", sub: d.alone ? undefined : "같은 그룹에 USB 컨트롤러 0000:5e:00.2 가 있습니다." },
                  { state: "ok", text: "nova.conf device_spec · alias 일치" },
                ]}
              />
              <Actions>
                <Button to={`/maintenance?target=${encodeURIComponent(target)}`}>유지보수 작업</Button>
              </Actions>
              <Note kind="blue">바인딩 전환은 연결된 VM이 없을 때만 실행됩니다. 재부팅 후에도 유지하려면 Host 구성에 반영해야 합니다.</Note>
            </Panel>
          </>
        }
      >
        <Note>Passthrough GPU는 VM에 넘어간 동안 Host에서 사용률, 온도, 메모리를 볼 수 없습니다. 지표는 VM 안에서 수집해야 합니다.</Note>
        <TabPanel>
          <Tab label="GPU 목록">
            <Toolbar placeholder="Host, PCI 주소, VM 이름을 입력해 주세요." chips={["전체", "VM 사용 중", "가용", "문제 있음"]} />
            <DataTable
              minWidth={900}
              selected={picked}
              onSelect={setPicked}
              columns={[
                { name: "Host / GPU", weight: 17 },
                { name: "모델", weight: 11 },
                { name: "PCI 주소", weight: 13 },
                { name: "드라이버", weight: 10 },
                { name: "IOMMU", weight: 8, align: "right" },
                { name: "연결 VM", weight: 13 },
                { name: "상태", weight: 16 },
                { name: "작업", weight: 7 },
              ]}
              rows={devices.map((x, n) => [
                `${x.host} / ${x.gpu}`,
                x.model,
                <Mono>{x.pci}</Mono>,
                <Tag kind={x.driver === "vfio-pci" ? "blue" : "gray"}>{x.driver}</Tag>,
                x.iommu,
                x.vm ? vmLink(x.vm) : <Dim>없음</Dim>,
                <Status kind={x.state[0]}>{x.state[1]}</Status>,
                <RowMenu
                  label={`${x.host} ${x.gpu}`}
                  items={[
                    {
                      label: x.driver === "vfio-pci" ? "nvidia로 바인딩 전환" : "vfio-pci로 바인딩 전환",
                      onClick: () => rebind(n),
                      disabled: x.vm ? "VM 사용 중" : false,
                    },
                  ]}
                />,
              ])}
            />
          </Tab>
          <Tab label="Host 준비 상태">
            <DataTable
              minWidth={760}
              columns={[
                { name: "Host", weight: 16 },
                { name: "IOMMU", weight: 14 },
                { name: "nouveau 차단", weight: 14 },
                { name: "vfio-pci 바인딩", weight: 16 },
                { name: "SR-IOV", weight: 12 },
                { name: "Nova 설정", weight: 14 },
                { name: "판정", weight: 14 },
              ]}
              rows={[
                [
                  <L to="/hosts/gpu-node-11">gpu-node-11</L>,
                  <Status kind="ok">활성</Status>,
                  <Status kind="ok">차단됨</Status>,
                  "8 / 8",
                  <Dim>해당 없음</Dim>,
                  <Status kind="ok">일치</Status>,
                  <Status kind="ok">준비됨</Status>,
                ],
                [
                  <L to="/hosts/gpu-node-12">gpu-node-12</L>,
                  <Status kind="ok">활성</Status>,
                  <Status kind="ok">차단됨</Status>,
                  <Status kind="warn">7 / 8</Status>,
                  <Dim>해당 없음</Dim>,
                  <Status kind="ok">일치</Status>,
                  <Status kind="bad">{`확인 필요 ${count((v) => v.host === "gpu-node-12" && (v.state[0] === "warn" || v.state[0] === "bad"))}건`}</Status>,
                ],
              ]}
            />
          </Tab>
          <Tab label="Nova 설정">
            <Code>{`[pci]
device_spec = { "vendor_id": "10de",
                "product_id": "2335" }
alias = { "vendor_id": "10de",
          "product_id": "2335",
          "device_type": "type-PCI",
          "name": "h200" }

# flavor
pci_passthrough:alias = h200:1`}</Code>
            <Note>이 Host에서 읽은 실제 Vendor · Product ID로 만든 설정입니다.</Note>
          </Tab>
        </TabPanel>
      </Split>
    </Page>
  );
}
