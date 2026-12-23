import { useId, useState, type ReactNode } from "react";
import s from "./ui.module.css";

type RadioItem = string | { label: string; sub: string };

export function RadioGroup({
  legend,
  items,
  defaultIndex = 0,
  onChange,
}: {
  legend: string;
  items: RadioItem[];
  defaultIndex?: number;
  onChange?: (index: number) => void;
}) {
  const name = useId();
  return (
    <fieldset className={s.fieldset}>
      <legend>{legend}</legend>
      {items.map((it, i) => {
        const label = typeof it === "string" ? it : it.label;
        return (
          <label key={label} className={s.radio}>
            <input type="radio" name={name} defaultChecked={i === defaultIndex} onChange={() => onChange?.(i)} />
            <span>
              {label}
              {typeof it !== "string" && <span className={s.checkSub}>{it.sub}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** 카드 모양의 라디오. 예: MIG Profile 선택. */
export function RadioCards({
  legend,
  items,
  defaultIndex = 0,
  onChange,
}: {
  legend: string;
  items: { label: string; meta: string; disabled?: boolean }[];
  defaultIndex?: number;
  onChange?: (index: number) => void;
}) {
  const name = useId();
  const [value, setValue] = useState(defaultIndex);
  return (
    <fieldset className={s.fieldset}>
      <legend>{legend}</legend>
      {items.map((it, i) => (
        <label key={it.label} className={`${s.radioCard} ${i === value ? s.radioCardOn : ""} ${it.disabled ? s.radioCardOff : ""}`}>
          <input
            type="radio"
            name={name}
            checked={i === value}
            disabled={it.disabled}
            onChange={() => {
              setValue(i);
              onChange?.(i);
            }}
          />
          <span className={s.grow}>{it.label}</span>
          <span className={s.dim}>{it.meta}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function HostSelect({ options, value, onChange }: { options: string[]; value?: string; onChange?: (value: string) => void }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        Host
      </label>
      <select id={id} className={s.select} value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </>
  );
}

export function Field({
  label,
  value,
  placeholder,
  name,
  required,
}: {
  label: string;
  value?: string;
  placeholder?: string;
  name?: string;
  required?: boolean;
}) {
  return (
    <label className={s.field}>
      <span>{label}</span>
      <input type="text" name={name} required={required} defaultValue={value} placeholder={placeholder} />
    </label>
  );
}

export function MethodCard({ title, sub, selected, onSelect }: { title: string; sub: string; selected?: boolean; onSelect?: () => void }) {
  return (
    <button type="button" className={`${s.methodCard} ${selected ? s.methodCardOn : ""}`} aria-pressed={!!selected} onClick={onSelect}>
      <span className={s.methodTitle}>{title}</span>
      <span className={s.methodSub}>{sub}</span>
    </button>
  );
}

/** Host 토폴로지의 NUMA Node 상자. */
export function NumaBox({ node, cpus, memory, groups }: { node: number; cpus: string; memory: string; groups: { title: string; items: ReactNode }[] }) {
  return (
    <div className={s.numa}>
      <div className={s.numaHead}>
        <strong>NUMA Node {node}</strong>
        <span className={s.dim}>
          CPU {cpus} · {memory}
        </span>
      </div>
      {groups.map((g) => (
        <div key={g.title} className={s.numaGroup}>
          <span className={s.numaGroupTitle}>{g.title}</span>
          <div className={s.numaChips}>{g.items}</div>
        </div>
      ))}
    </div>
  );
}
