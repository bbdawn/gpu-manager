// 실제 서버(gpu-server)에 연결된 노드 접속 화면. 목업은 pages/NodesPage.tsx 다.
import { useState } from "react";
import { useCollectNode, useDeleteNode, useLiveNodes, type LiveNode } from "@/api/live";
import { Actions, Button, Checklist, DataTable, Dim, KV, Note, Num, Page, Panel, Split, Status, Tag, Tiles, Toolbar, toast, useAction } from "@/components";
import { methodLabel, needsCheck, SourceNote, stateView, when } from "./shared";

function PathPanel({ node }: { node: LiveNode }) {
  const collect = useCollectNode();
  const remove = useDeleteNode();
  const [dialog, ask] = useAction();
  const test = () =>
    collect.mutate(node.name, {
      onSuccess: (n) => toast(needsCheck(n) ? `${n.name} 연결 테스트 실패: ${n.error ?? stateView[n.state].label}` : `${n.name} 연결 테스트를 통과했습니다.`),
      onError: (e) => toast(e.message),
    });
  const confirmDelete = () =>
    ask({
      title: `${node.name} 등록 삭제`,
      body: <Note>gpu-server 의 등록과 마지막 수집 결과만 지웁니다. 노드에는 아무것도 하지 않습니다.</Note>,
      submitLabel: "삭제",
      onConfirm: () => remove.mutate(node.name, { onSuccess: () => toast(`${node.name} 등록을 삭제했습니다.`), onError: (e) => toast(e.message) }),
    });
  return (
    <Panel title={`${node.name} 접속 경로`}>
      {dialog}
      <Checklist items={node.path.map((p) => ({ state: p.state, text: p.label, sub: p.detail }))} />
      {node.pathNote && <Note kind="red">{node.pathNote}</Note>}
      <SourceNote source={node.source} />
      <KV
        labelWidth={96}
        items={[
          ["접속 대상", node.method === "local" ? "이 장비에서 직접 실행" : node.target],
          ["실행 명령", `${node.command} json inventory`],
          ["마지막 확인", node.checkedAt ? `${when(node.checkedAt)} · ${node.durationMs} ms` : "아직 수집하지 않음"],
          ["마지막 성공", when(node.lastSeen)],
        ]}
      />
      <Actions>
        <Button variant="primary" onClick={test}>
          {collect.isPending ? "테스트 중…" : "연결 테스트"}
        </Button>
        <Button to={`/nodes/${encodeURIComponent(node.name)}`}>수집 데이터 보기</Button>
        <Button danger onClick={confirmDelete}>
          등록 삭제
        </Button>
      </Actions>
    </Panel>
  );
}

export default function NodesLivePage() {
  const { data, isPending, error, refetch, isFetching } = useLiveNodes();
  const [picked, setPicked] = useState<string | null>(null);
  const nodes = data?.items ?? [];
  // 고른 노드가 없으면 확인이 필요한 첫 노드를 보여준다.
  const selected = nodes.find((n) => n.name === picked) ?? nodes.find(needsCheck) ?? nodes[0];
  const count = (f: (n: LiveNode) => boolean) => String(nodes.filter(f).length);

  return (
    <Page
      title="노드 접속"
      actions={
        <Button variant="primary" icon="add" to="/nodes/new">
          노드 등록
        </Button>
      }
    >
      {error && <Note kind="red">{error.message}</Note>}
      <Tiles
        items={[
          { label: "연결됨", value: count((n) => n.state === "connected"), kind: "ok" },
          { label: "응답 지연", value: count((n) => n.state === "slow"), kind: "warn" },
          { label: "확인 필요", value: count(needsCheck), kind: "bad" },
          { label: "수집 전", value: count((n) => n.state === "pending") },
          { label: "GPU (NVML)", value: String(nodes.reduce((sum, n) => sum + n.gpuCount, 0)) },
        ]}
      />
      {!isPending && !error && nodes.length === 0 ? (
        <Panel title="등록된 노드가 없습니다">
          <Note>
            GPU 노드에 gpu-manager 를 설치한 뒤, 이 장비에서 `ssh 대상` 으로 접속되는 이름을 등록하면 60초마다 상태를 수집합니다. Bastion 은 ~/.ssh/config 의
            ProxyJump 설정을 그대로 씁니다.
          </Note>
          <Actions>
            <Button variant="primary" icon="add" to="/nodes/new">
              노드 등록
            </Button>
          </Actions>
        </Panel>
      ) : (
        <Split side={selected && <PathPanel key={selected.name} node={selected} />}>
          <Panel label="노드 목록">
            <Toolbar
              placeholder="노드 이름, 위치 또는 접속 대상을 입력해 주세요."
              chips={["전체", "SSH", "이 장비", "확인 필요만"]}
              match={{ "확인 필요만": (r) => r.kinds.includes("bad") }}
              right={
                <Button icon="refresh" onClick={() => void refetch()}>
                  {isFetching ? "불러오는 중…" : "새로 고침"}
                </Button>
              }
            />
            {isPending ? (
              <p>노드 목록을 불러오는 중입니다.</p>
            ) : (
              <DataTable
                minWidth={900}
                selected={selected ? nodes.indexOf(selected) : undefined}
                onSelect={(i) => setPicked(nodes[i].name)}
                columns={[
                  { name: "노드", weight: 15 },
                  { name: "위치", weight: 13 },
                  { name: "접속 방식", weight: 10 },
                  { name: "접속 대상", weight: 18 },
                  { name: "GPU", weight: 7, align: "right" },
                  { name: "Driver", weight: 11 },
                  { name: "마지막 성공", weight: 12 },
                  { name: "연결 상태", weight: 14 },
                ]}
                rows={nodes.map((n) => [
                  n.name,
                  n.site || <Dim>미지정</Dim>,
                  <Tag kind={n.method === "local" ? "blue" : "gray"}>{methodLabel(n)}</Tag>,
                  n.method === "local" ? <Dim>직접 실행</Dim> : n.target,
                  <Num>{n.lastSeen ? String(n.gpuCount) : "-"}</Num>,
                  n.driverVersion || <Dim>-</Dim>,
                  <Num>{when(n.lastSeen)}</Num>,
                  <Status kind={stateView[n.state].kind}>{stateView[n.state].label}</Status>,
                ])}
              />
            )}
          </Panel>
        </Split>
      )}
    </Page>
  );
}
