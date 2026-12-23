import { useSearchParams } from "react-router";
import { Bar, Button, DataTable, KV, L, Note, Num, Page, Panel, Split, Status, Tag, Tiles, Toolbar } from "@/components";
import { gpuPath } from "@/mocks/gpus";
import { useMig } from "@/mocks/mig";
import { allWorkloads, projects } from "@/mocks/workloads";
import { trailTo } from "@/mocks/infra";

/** Workload / VM 단위: GPU 를 누가 쓰고 있는지. */
export default function WorkloadsPage() {
  // 고른 Workload 를 주소(?w=이름)에 둔다. 다른 화면의 VM 링크가 같은 주소로 들어온다.
  useMig();
  const workloads = allWorkloads();
  const [params, setParams] = useSearchParams();
  const setPicked = (name: string) => setParams({ w: name }, { replace: true });
  const selected = workloads.find((w) => w.name === params.get("w")) ?? workloads[0];
  const idle = workloads.filter((w) => w.state[1].startsWith("유휴"));

  return (
    <Page title="Workload · VM" actions={<Button icon="refresh">새로 고침</Button>}>
      <Tiles
        items={[
          { label: "GPU 사용 VM", value: "47" },
          { label: "GPU 사용 Pod", value: "19" },
          { label: "프로젝트", value: "6" },
          { label: "유휴", value: "4", kind: "warn", sub: "7일 넘게 사용률 5% 미만" },
          { label: "오류", value: "1", kind: "bad" },
          { label: "평균 GPU 사용률", value: "58%" },
        ]}
      />
      <Split
        side={
          <>
            <Panel title={`${selected.name} 자원 경로`}>
              <KV
                labelWidth={96}
                items={[
                  ...trailTo({ host: selected.host })
                    .slice(0, 3)
                    .map((t, i): [string, React.ReactNode] => [["Data Center", "구역", "Rack"][i], <L to={t.to}>{t.label.replace("Rack ", "")}</L>]),
                  ["Host", <L to={`/hosts/${selected.host}`}>{selected.host}</L>],
                  ["GPU Card", <L to={gpuPath(selected.host, selected.gpu)}>{selected.gpu}</L>],
                  ["GPU Resource", selected.resource],
                  ["Workload", `${selected.name} (${selected.kind})`],
                  ["프로젝트", selected.project],
                  ["소유자", selected.owner],
                ]}
              />
            </Panel>
            <Panel title="프로젝트별 사용">
              <DataTable
                minWidth={300}
                columns={[
                  { name: "프로젝트", weight: 34 },
                  { name: "Workload", weight: 22, align: "right" },
                  { name: "평균 사용률", weight: 44 },
                ]}
                rows={projects.map(([name, n, util]) => [name, String(n), <Bar value={util} width={56} tone={util < 5 ? "warn" : "default"} />])}
              />
            </Panel>
            <Note>{`유휴 Workload ${idle.length}건이 GPU 자원을 잡고 있습니다. 소유자에게 회수 여부를 확인해 주세요.`}</Note>
          </>
        }
      >
        <Panel label="Workload 목록">
          <Toolbar
            placeholder="이름, 프로젝트, 소유자를 입력해 주세요."
            chips={["전체", "VM", "Pod", "유휴", "오류"]}
            match={{ 오류: (r) => r.kinds.includes("bad") }}
          />
          <DataTable
            minWidth={900}
            selected={workloads.indexOf(selected)}
            onSelect={(i) => setPicked(workloads[i].name)}
            columns={[
              { name: "Workload", weight: 15 },
              { name: "유형", weight: 7 },
              { name: "프로젝트", weight: 9 },
              { name: "GPU 자원", weight: 18 },
              { name: "Host", weight: 12 },
              { name: "GPU", weight: 9 },
              { name: "GPU 사용률", weight: 12 },
              { name: "가동", weight: 6, align: "right" },
              { name: "상태", weight: 12 },
            ]}
            rows={workloads.map((w) => [
              w.name,
              <Tag kind={w.kind === "VM" ? "blue" : "gray"}>{w.kind}</Tag>,
              w.project,
              w.resource,
              <L to={`/hosts/${w.host}`}>{w.host}</L>,
              w.gpu,
              <Bar value={w.util} width={48} tone={w.util < 5 ? "warn" : "default"} />,
              <Num>{w.since}</Num>,
              <Status kind={w.state[0]}>{w.state[1]}</Status>,
            ])}
          />
        </Panel>
      </Split>
    </Page>
  );
}
