import * as nodeStore from "./nodes";

// 경로별 목업 응답. 서버 API 가 생기면 화면 코드는 그대로 두고 이 파일만 걷어낸다.
const handlers: Record<string, () => unknown> = {
  "/v1/nodes": () => ({ items: nodeStore.nodes }),
};

export async function mockRequest<T>(path: string): Promise<T> {
  const handler = handlers[path];
  if (!handler) throw new Error(`목업 응답이 없는 경로입니다: ${path}`);
  await new Promise((resolve) => setTimeout(resolve, 150));
  return handler() as T;
}
