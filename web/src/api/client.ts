import { mockRequest } from "@/mocks/handlers";

/** VITE_API_MOCK=false 로 실행하면 실제 서버(/api)를 호출한다. 기본은 목업 데이터다. */
const useMock = import.meta.env.VITE_API_MOCK !== "false";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (useMock) return mockRequest<T>(path);
  const res = await fetch(`/api${path}`, { ...init, headers: { Accept: "application/json", ...init?.headers } });
  if (!res.ok) throw new ApiError(res.status, `${init?.method ?? "GET"} ${path} 요청이 실패했습니다 (${res.status}).`);
  return (await res.json()) as T;
}
