// 목업 화면: 값이 코드에 직접 들어 있다. 실제 데이터로 바꿀 때는 pages/NodesPage.tsx 처럼 API 훅을 거친다.
import type { ReactNode } from "react";
import { Bar, Button, DataTable, Dim, L, Mono, Num, Page, Panel, Status, Tag, Tiles, Toolbar, download } from "@/components";
import { allGpus, gpuPath } from "@/mocks/gpus";

// 실제로는 서버가 페이지 단위로 내려준다.
const gpuRows: ReactNode[][] = allGpus().map((g) => [
  <L to={gpuPath(g.host, g.index)}>{`${g.host} / GPU ${g.index}`}</L>,
  g.model,
  <Mono>{g.bus}</Mono>,
  g.hidden ? (
    <Dim>{g.hidden === "down" ? "확인 불가" : "VM에서 수집"}</Dim>
  ) : (
    <Bar value={g.memPct} label={`${((g.memPct * g.cap) / 100).toFixed(1)} / ${g.cap} GiB`} width={64} />
  ),
  g.hidden ? <Dim>-</Dim> : <Bar value={g.util} width={56} />,
  g.hidden ? "" : <Num>{`${g.temp}℃`}</Num>,
  g.hidden ? "" : <Num>{`${g.power} W`}</Num>,
  <Tag kind={g.mode === "Passthrough" ? "gray" : "blue"}>{g.mode}</Tag>,
  g.alloc,
  g.hidden === "down" ? <Status kind="off">확인 불가</Status> : g.issue ? <Status kind={g.issue[0]}>{g.issue[1]}</Status> : <Status kind="ok">정상</Status>,
]);

export default function GpuListPage() {
  return (
    <Page
      title="GPU 목록"
      actions={
        <>
          <Button
            icon="download"
            onClick={() =>
              download(
                "gpus.csv",
                [
                  "host,gpu,model,pci,mode,alloc,state",
                  ...allGpus().map((g) =>
                    [g.host, g.index, g.model, g.bus, g.mode, g.alloc, g.hidden === "down" ? "확인 불가" : (g.issue?.[1] ?? "정상")].join(","),
                  ),
                ].join("\n"),
              )
            }
          >
            내보내기
          </Button>
          <Button icon="refresh">새로 고침</Button>
        </>
      }
    >
      <Tiles
        items={[
          { label: "물리 GPU", value: "54" },
          { label: "MIG", value: "34", sub: "Host 5대" },
          { label: "vGPU · Time-slicing", value: "4", sub: "Host 1대" },
          { label: "Passthrough", value: "16", sub: "Host 2대" },
          { label: "평균 사용률", value: "58%" },
          { label: "평균 온도", value: "63℃" },
        ]}
      />
      <Panel label="GPU 목록">
        <Toolbar placeholder="Host, 모델, UUID를 입력해 주세요." chips={["전체", "MIG", "vGPU", "Passthrough", "확인 필요만"]} />
        <DataTable
          minWidth={1080}
          columns={[
            { name: "Host / GPU", weight: 15 },
            { name: "모델", weight: 9 },
            { name: "PCI Bus ID", weight: 11 },
            { name: "메모리", weight: 14 },
            { name: "사용률", weight: 10 },
            { name: "온도", weight: 6, align: "right" },
            { name: "전력", weight: 7, align: "right" },
            { name: "모드", weight: 8 },
            { name: "할당", weight: 10 },
            { name: "상태", weight: 10 },
          ]}
          rows={gpuRows}
        />
      </Panel>
    </Page>
  );
}
