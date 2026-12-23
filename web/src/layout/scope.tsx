import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { datacenters } from "@/mocks/infra";

type Scope = { datacenter: string; zone: string; setDatacenter: (id: string) => void; setZone: (zone: string) => void };

const ScopeContext = createContext<Scope | null>(null);

/** 헤더에서 고른 조회 범위(데이터센터, 구역). "all" 은 전체를 뜻한다. */
export function ScopeProvider({ children }: { children: ReactNode }) {
  const [datacenter, setDc] = useState("all");
  const [zone, setZone] = useState("all");
  const value = useMemo(
    () => ({
      datacenter,
      zone,
      setDatacenter: (id: string) => {
        setDc(id);
        setZone("all");
      },
      setZone,
    }),
    [datacenter, zone],
  );
  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
}

export function useScope(): Scope {
  const scope = useContext(ScopeContext);
  if (!scope) throw new Error("ScopeProvider 안에서만 쓸 수 있습니다.");
  return scope;
}

export function zonesOf(datacenter: string): string[] {
  return datacenters.filter((d) => datacenter === "all" || d.id === datacenter).flatMap((d) => d.zones);
}
