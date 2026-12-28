// 헤더 오른쪽의 통합 검색, 알림, 역할 전환.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Icon, Select, Status } from "@/components";
import { roleLabel, setRole, useRole, type Role } from "@/components/session";
import { alerts } from "@/mocks/alerts";
import { allGpus, gpuPath } from "@/mocks/gpus";
import { datacenterOf, hosts, racks, useInfra } from "@/mocks/infra";
import { migHosts, useMig } from "@/mocks/mig";
import { allWorkloads } from "@/mocks/workloads";
import s from "./shell.module.css";

type Hit = { kind: string; label: string; sub: string; to: string; text: string };

/** 이름 하나로 Host, Rack, 스위치·스토리지, GPU, Workload, mdev 를 찾는다. */
function useIndex(): Hit[] {
  useInfra();
  useMig();
  return useMemo(() => {
    const out: Hit[] = [];
    const add = (kind: string, label: string, sub: string, to: string, extra = "") =>
      out.push({ kind, label, sub, to, text: `${label} ${sub} ${extra}`.toLowerCase() });
    for (const h of hosts) add("Host", h.name, `${h.gpuModel} × ${h.gpus} · ${h.rack ? `Rack ${h.rack}` : "위치 미지정"}`, `/hosts/${h.name}`, h.model);
    for (const r of racks) {
      add("Rack", r.id, `${datacenterOf(r.datacenter)?.name} · ${r.zone}`, `/racks/${r.id}`);
      for (const d of r.devices) {
        if (d.kind !== "switch" && d.kind !== "storage") continue;
        const [name, spec] = d.label.split(" · ");
        add(
          d.kind === "switch" ? "스위치" : "스토리지",
          name,
          `${spec ?? d.note ?? ""} · Rack ${r.id} U${d.u}`,
          d.kind === "switch" ? "/switches" : "/storage",
        );
      }
    }
    for (const g of allGpus()) add("GPU", `${g.host} / GPU ${g.index}`, `${g.model} · ${g.bus}`, gpuPath(g.host, g.index), g.uuid);
    for (const w of allWorkloads())
      add(w.kind, w.name, `${w.project} · ${w.host} ${w.gpu} · ${w.resource}`, `/workloads?w=${encodeURIComponent(w.name)}`, w.owner);
    for (const [host, gpus] of Object.entries(migHosts))
      gpus.forEach((g, gi) =>
        g.instances.forEach((i) => i.uuid && add("mdev", i.uuid, `${host} / GPU ${gi} · ${i.profile}${i.vm ? ` · ${i.vm}` : ""}`, "/mig")),
      );
    return out;
  }, []);
}

export function GlobalSearch() {
  const index = useIndex();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? index.filter((h) => words.every((w) => h.text.includes(w))).slice(0, 8) : [];

  useEffect(() => {
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    // "/" 를 누르면 어디서든 검색 칸으로 간다. 글을 입력하는 중에는 건드리지 않는다.
    const slash = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", slash);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", slash));
  }, []);

  const go = (h: Hit) => (setOpen(false), setQuery(""), input.current?.blur(), navigate(h.to));
  return (
    <div className={s.find} ref={root} role="search">
      <Icon name="search" className={s.findIcon} />
      <input
        ref={input}
        className={s.findInput}
        type="search"
        placeholder="Host, GPU, VM, mdev UUID 검색"
        aria-label="통합 검색"
        role="combobox"
        aria-expanded={open && words.length > 0}
        aria-controls={id}
        aria-activedescendant={hits.length ? `${id}-${active}` : undefined}
        value={query}
        onChange={(e) => (setQuery(e.target.value), setActive(0), setOpen(true))}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => (hits.length ? (i + 1) % hits.length : 0)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => (hits.length ? (i - 1 + hits.length) % hits.length : 0)));
          else if (e.key === "Enter" && hits[active]) (e.preventDefault(), go(hits[active]));
          else if (e.key === "Escape") (setOpen(false), setQuery(""));
        }}
      />
      {!query && <kbd className={s.findKey}>/</kbd>}
      {open && words.length > 0 && (
        <ul className={s.findMenu} role="listbox" id={id} aria-label="검색 결과">
          {hits.length === 0 && <li className={s.findNone}>찾은 항목이 없습니다.</li>}
          {hits.map((h, i) => (
            <li
              key={h.kind + h.label}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`${s.findHit} ${i === active ? s.findHitOn : ""}`}
              onPointerEnter={() => setActive(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => go(h)}
            >
              <span className={s.findKind}>{h.kind}</span>
              <span className={s.findLabel}>{h.label}</span>
              <span className={s.findSub}>{h.sub}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AlertBell() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", esc));
  }, [open]);
  const bad = alerts.filter((a) => a.kind === "bad").length;
  return (
    <div className={s.bell} ref={root}>
      <button
        type="button"
        className={`${s.bellBtn} ${open ? s.bellOpen : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`확인 필요 ${alerts.length}건, 그중 장애 ${bad}건`}
        onClick={() => setOpen(!open)}
      >
        <Icon name="notifications" />
        <span className={s.bellCount}>{alerts.length}</span>
      </button>
      {open && (
        <div className={s.bellMenu}>
          <div className={s.bellHead}>
            <strong>확인 필요</strong>
            <span>{`장애 ${bad} · 주의 ${alerts.length - bad}`}</span>
          </div>
          <ul className={s.bellList}>
            {alerts.map((a) => (
              <li key={a.title}>
                <Link to={a.to} className={s.bellItem} onClick={() => setOpen(false)}>
                  <Status kind={a.kind}>{a.title}</Status>
                  <span className={s.bellSub}>{a.sub}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/alerts" className={s.bellAll} onClick={() => setOpen(false)}>
            모니터링 · 알림 열기
          </Link>
        </div>
      )}
    </div>
  );
}

/** 목업에서만 쓰는 역할 전환. 조회 전용으로 바꾸면 작업 메뉴와 저장 버튼이 막힌다. */
export function RoleSwitch() {
  const role = useRole();
  return (
    <div className={s.user}>
      <Icon name="account_circle" />
      <Select
        size="sm"
        label="역할"
        value={role}
        onChange={(v) => setRole(v as Role)}
        options={(Object.keys(roleLabel) as Role[]).map((r) => ({ value: r, label: roleLabel[r] }))}
      />
    </div>
  );
}
