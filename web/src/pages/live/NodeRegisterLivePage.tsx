// 실제 서버(gpu-server)에 노드를 등록한다. 목업은 pages/NodeRegisterPage.tsx 다.
import { useState } from "react";
import { useNavigate } from "react-router";
import { useCreateNode } from "@/api/live";
import { Actions, Button, Checklist, Field, Note, Page, Panel, Split, toast } from "@/components";
import { needsCheck, stateView } from "./shared";

export default function NodeRegisterLivePage() {
  const create = useCreateNode();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="노드 등록" crumb={{ to: "/nodes", label: "노드 접속" }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (create.isPending) return;
          const v = Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k, x]) => [k, String(x).trim()]));
          setError(null);
          create.mutate(
            { name: v.name, target: v.target, command: v.command, site: v.site },
            {
              onSuccess: (n) => {
                toast(
                  needsCheck(n)
                    ? `${n.name}을(를) 등록했지만 수집에 실패했습니다 (${stateView[n.state].label}). 접속 경로를 확인해 주세요.`
                    : `${n.name}을(를) 등록했습니다. GPU ${n.gpuCount}개를 확인했습니다.`,
                );
                void navigate("/nodes");
              },
              onError: (err) => setError(err.message),
            },
          );
        }}
      >
        <Split
          side={
            <Panel title="등록하면 일어나는 일">
              <Checklist
                items={[
                  { state: "ok", text: "이 장비에서 ssh 실행", sub: "~/.ssh/config, ssh-agent, ProxyJump(Bastion)를 그대로 씁니다" },
                  { state: "ok", text: "노드에서 gpu-manager json inventory 실행", sub: "조회만 합니다. 노드의 설정은 바꾸지 않습니다" },
                  { state: "ok", text: "결과 저장 후 60초마다 다시 수집", sub: "gpu-server 가 켜져 있는 동안만 수집합니다" },
                ]}
              />
              <Note>비밀번호를 묻는 접속은 지원하지 않습니다. 터미널에서 `ssh 대상` 이 비밀번호 없이 되는지 먼저 확인해 주세요.</Note>
            </Panel>
          }
        >
          <Panel title="노드 정보">
            <Field label="노드 이름" name="name" required placeholder="gpu-node-01" />
            <Field label="SSH 접속 대상" name="target" required placeholder="gpu-node-01 또는 ops@10.20.1.11 (이 장비면 local)" />
            <Field label="gpu-manager 실행 명령" name="command" value="gpu-manager" required placeholder="sudo -n /usr/local/bin/gpu-manager" />
            <Field label="위치 (선택)" name="site" placeholder="판교 A존" />
            <Note>
              접속 대상에는 ~/.ssh/config 의 Host 이름이나 user@host 를 적습니다. gpu-manager 가 PATH 에 없으면 전체 경로를, mdev 와 VM 연결까지 보려면 sudo -n
              을 붙여 주세요.
            </Note>
            {error && <Note kind="red">{error}</Note>}
            <Actions>
              <Button variant="primary" submit>
                {create.isPending ? "등록하고 수집하는 중…" : "등록"}
              </Button>
              <Button to="/nodes">취소</Button>
            </Actions>
          </Panel>
        </Split>
      </form>
    </Page>
  );
}
