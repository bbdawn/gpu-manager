import { Button, Page, Panel } from "@/components";

export default function NotFoundPage() {
  return (
    <Page title="화면을 찾을 수 없음" collected={false}>
      <Panel>
        <p>주소가 바뀌었거나 없는 화면입니다.</p>
        <div>
          <Button to="/">개요로 이동</Button>
        </div>
      </Panel>
    </Page>
  );
}
