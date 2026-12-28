import { mockRequest } from "@/mocks/handlers";

/**
 * VITE_API_MOCK=false 로 실행·빌드하면 실제 서버(/api)를 호출한다. 기본은 목업 데이터다.
 * gpu-server 에 내장하는 빌드(npm run build:server)는 항상 실제 서버를 쓴다.
 */
export const isMock = import.meta.env.VITE_API_MOCK !== "false";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Options = { method?: "GET" | "POST" | "DELETE"; body?: unknown };

export async function request<T>(path: string, { method = "GET", body }: Options = {}): Promise<T> {
  if (isMock) return mockRequest<T>(path);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      // 서버는 값을 바꾸는 요청을 JSON 으로만 받는다 (다른 사이트의 form 전송을 막기 위해).
      headers: { Accept: "application/json", ...(method === "GET" ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "gpu-server 에 연결하지 못했습니다. 서버가 실행 중인지 확인해 주세요.");
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data && typeof data === "object" && "error" in data ? String(data.error) : `${method} ${path} 요청이 실패했습니다 (${res.status}).`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}
