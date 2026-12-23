import { useQuery } from "@tanstack/react-query";
import { request } from "./client";
import type { NodeList } from "./types";

/** 노드 목록과 연결 상태. SSH 방식 노드의 조회 주기(60초)에 맞춰 갱신한다. */
export function useNodes() {
  return useQuery({
    queryKey: ["nodes"],
    queryFn: () => request<NodeList>("/v1/nodes"),
    refetchInterval: 60_000,
  });
}
