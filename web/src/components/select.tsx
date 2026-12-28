// 브라우저 기본 <select> 대신 쓰는 선택 상자. 모양을 화면과 맞추고, 항목에 보조 설명을 붙일 수 있다.
// 폼 안에서는 name 을 주면 숨은 input 으로 값이 함께 전송된다.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./primitives";
import s from "./ui.module.css";

export type SelectOption = { value: string; label: string; hint?: string };

type SelectProps = {
  options: (string | SelectOption)[];
  /** 화면 낭독기가 읽을 이름. 보이는 라벨이 따로 있으면 그 글자를 넣는다. */
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  /** sm 은 표 아래나 패널 제목 옆처럼 좁은 자리에 쓴다. */
  size?: "md" | "sm";
  /** 폼의 한 줄을 다 채운다. */
  block?: boolean;
  autoFocus?: boolean;
};

export function Select({ options, label, value, defaultValue, onChange, name, size = "md", block, autoFocus }: SelectProps) {
  const opts = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const [inner, setInner] = useState(defaultValue ?? opts[0]?.value ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = opts.find((o) => o.value === (value ?? inner)) ?? opts[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), e.preventDefault(), setOpen(false));
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("resize", close);
    return () => (
      document.removeEventListener("pointerdown", away),
      document.removeEventListener("keydown", esc, true),
      window.removeEventListener("resize", close)
    );
  }, [open]);

  // 목록은 화면 기준으로 띄워서 표나 창의 스크롤 영역에 잘리지 않게 한다. 아래에 자리가 없으면 위로 연다.
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const height = Math.min(opts.length * 36 + 10, 300);
    const below = innerHeight - r.bottom - 8;
    setPlace({
      left: Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 180) - 8)),
      minWidth: r.width,
      ...(below >= height || below >= r.top
        ? { top: r.bottom + 4, maxHeight: Math.min(300, below) }
        : { bottom: innerHeight - r.top + 4, maxHeight: Math.min(300, r.top - 8) }),
    });
  }, [open, opts.length]);

  if (!current) return null;
  const show = () => (setActive(Math.max(0, opts.indexOf(current))), setOpen(true));
  const pick = (o: SelectOption) => {
    setInner(o.value);
    if (o.value !== current.value) onChange?.(o.value);
    setOpen(false);
    btn.current?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), show());
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => (i + 1) % opts.length));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => (i - 1 + opts.length) % opts.length));
    else if (e.key === "Home") (e.preventDefault(), setActive(0));
    else if (e.key === "End") (e.preventDefault(), setActive(opts.length - 1));
    else if (e.key === "Enter" || e.key === " ") (e.preventDefault(), pick(opts[active]));
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className={`${s.sel} ${block ? s.selBlock : ""}`} ref={root}>
      {name && <input type="hidden" name={name} value={current.value} />}
      <button
        ref={btn}
        type="button"
        className={`${s.selBtn} ${size === "sm" ? s.selSm : ""} ${open ? s.selOpen : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={`${label}: ${current.label}`}
        autoFocus={autoFocus}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className={s.selValue}>{current.label}</span>
        <Icon name="expand_more" className={s.selCaret} />
      </button>
      {open && (
        // 라벨 안에 놓였을 때 항목을 누른 것이 버튼을 다시 누른 것으로 전달되지 않게 막는다.
        <ul className={s.selMenu} role="listbox" id={id} aria-label={label} style={place} onClick={(e) => e.preventDefault()}>
          {opts.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === current.value}
              className={`${s.selOpt} ${i === active ? s.selOptActive : ""}`}
              onPointerEnter={() => setActive(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              <span className={s.selCheck}>{o.value === current.value && <Icon name="check" />}</span>
              <span className={s.selOptLabel}>{o.label}</span>
              {o.hint && <span className={s.selHint}>{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
