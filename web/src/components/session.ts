// 지금 화면을 보는 사람의 역할. 목업이라 헤더에서 바꿔 볼 수 있다.
// 실제로는 서버가 판단하고, 화면은 할 수 없는 작업을 흐리게 보여주기만 한다.
import { useSyncExternalStore } from "react";

export type Role = "operator" | "viewer";
export const roleLabel: Record<Role, string> = { operator: "운영자", viewer: "조회 전용" };
export const VIEW_ONLY = "조회 전용 권한";

let role: Role = "operator";
const listeners = new Set<() => void>();

export const getRole = () => role;
export function setRole(next: Role) {
  role = next;
  listeners.forEach((l) => l());
}
export function useRole(): Role {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => role,
  );
}
