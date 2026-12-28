import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components";
import { datacenters, racks, useInfra } from "@/mocks/infra";
import { useScope, zonesOf } from "./scope";
import s from "./shell.module.css";

type Option = { value: string; label: string; hint?: string };

/** 헤더의 범위 한 칸. 누르면 목록이 열리고, 방향키·Enter·Esc 로도 고를 수 있다. */
function Segment({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    // 클릭해도 버튼에 포커스가 가지 않는 브라우저가 있어, Esc 는 문서 전체에서 듣는다.
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", esc));
  }, [open]);

  const show = () => (setActive(Math.max(0, options.indexOf(current))), setOpen(true));
  const pick = (o: Option) => (onChange(o.value), setOpen(false));
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), show());
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => (i + 1) % options.length));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => (i - 1 + options.length) % options.length));
    else if (e.key === "Home") (e.preventDefault(), setActive(0));
    else if (e.key === "End") (e.preventDefault(), setActive(options.length - 1));
    else if (e.key === "Enter" || e.key === " ") (e.preventDefault(), pick(options[active]));
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className={s.scopeSeg} ref={root}>
      <button
        type="button"
        className={`${s.scopeBtn} ${open ? s.scopeBtnOpen : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={`${label}: ${current.label}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className={s.scopeLabel}>{label}</span>
        <span className={value === "all" ? s.scopeAll : s.scopeValue}>{current.label}</span>
        <Icon name="expand_more" className={s.scopeCaret} />
      </button>
      {open && (
        <ul className={s.scopeMenu} role="listbox" id={id} aria-label={label}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === current.value}
              className={`${s.scopeOpt} ${i === active ? s.scopeOptActive : ""}`}
              onPointerEnter={() => setActive(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              <span className={s.scopeCheck}>{o.value === current.value && <Icon name="check" />}</span>
              <span className={s.scopeOptLabel}>{o.label}</span>
              {o.hint && <span className={s.scopeHint}>{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 조회 범위 선택. 고른 값은 데이터센터·Host 화면의 목록을 좁힌다. */
export function ScopePicker() {
  const scope = useScope();
  useInfra();
  const inDc = (id: string) => racks.filter((r) => r.datacenter === id).length;
  const scoped = racks.filter((r) => scope.datacenter === "all" || r.datacenter === scope.datacenter);
  const zones = [...new Set(zonesOf(scope.datacenter))];
  return (
    <div className={s.scope} role="group" aria-label="조회 범위">
      <Icon name="dns" className={s.scopeIcon} />
      <Segment
        label="데이터센터"
        value={scope.datacenter}
        onChange={scope.setDatacenter}
        options={[
          { value: "all", label: "전체", hint: `Rack ${racks.length}` },
          ...datacenters.map((d) => ({ value: d.id, label: d.name, hint: `${d.location} · Rack ${inDc(d.id)}` })),
        ]}
      />
      <span className={s.scopeSep} aria-hidden="true">
        /
      </span>
      <Segment
        label="구역"
        value={scope.zone}
        onChange={scope.setZone}
        options={[
          { value: "all", label: "전체", hint: `Rack ${scoped.length}` },
          ...zones.map((z) => ({ value: z, label: z, hint: `Rack ${scoped.filter((r) => r.zone === z).length}` })),
        ]}
      />
    </div>
  );
}
