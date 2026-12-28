// 표의 [작업] 칸에 두는 "⋯" 메뉴. 그 행에 할 수 있는 작업을 모아 보여준다.
// 할 수 없는 작업은 숨기지 않고 흐리게 두고 이유를 옆에 적는다.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./primitives";
import { useRole, VIEW_ONLY } from "./session";
import s from "./ui.module.css";

export type RowAction = { label: string; onClick: () => void; danger?: boolean; disabled?: string | false };

export function RowMenu({ label, items }: { label: string; items: RowAction[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const viewer = useRole() === "viewer";

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false), btn.current?.focus());
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => (
      document.removeEventListener("pointerdown", away),
      document.removeEventListener("keydown", esc, true),
      window.removeEventListener("resize", close),
      window.removeEventListener("scroll", close, true)
    );
  }, [open]);

  // 표의 스크롤 영역에 잘리지 않게 화면 기준으로 띄우고, 버튼의 오른쪽 끝에 맞춘다. 아래에 자리가 없으면 위로 연다.
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const height = items.length * 36 + 10;
    const up = innerHeight - r.bottom - 8 < height && r.top > height;
    setPlace({ right: Math.max(8, innerWidth - r.right), ...(up ? { bottom: innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
    menu.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open, items.length]);

  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const list = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
    list[next]?.focus();
  };

  return (
    // 행을 고르는 표 안에서도 메뉴를 누른 것이 행 선택으로 번지지 않게 한다.
    <span className={s.rowMenu} ref={root} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button
        ref={btn}
        type="button"
        className={`${s.rowMenuBtn} ${open ? s.rowMenuOpen : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label} 작업`}
        title="작업"
        onClick={() => setOpen(!open)}
      >
        <Icon name="more_horiz" />
      </button>
      {open && (
        <div className={s.rowMenuList} role="menu" id={id} aria-label={`${label} 작업`} ref={menu} style={place} onKeyDown={move}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`${s.rowMenuItem} ${it.danger ? s.rowMenuDanger : ""}`}
              disabled={viewer || !!it.disabled}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              <span>{it.label}</span>
              {(viewer || it.disabled) && <span className={s.rowMenuWhy}>{viewer ? VIEW_ONLY : it.disabled}</span>}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
