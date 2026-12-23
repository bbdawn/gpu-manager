import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "./actions";
import { icons, type IconName } from "./icons";
import s from "./ui.module.css";

export type Tone = "default" | "ok" | "warn" | "bad";
export type StatusKind = "ok" | "warn" | "bad" | "info" | "off";

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={`${s.icon} ${className ?? ""}`} viewBox="0 -960 960 960" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

export function Tag({ kind = "gray", children }: { kind?: "gray" | "blue" | "green" | "red"; children: ReactNode }) {
  return <span className={`${s.tag} ${s[`tag-${kind}`]}`}>{children}</span>;
}

export function Status({ kind, children }: { kind: StatusKind; children: ReactNode }) {
  return (
    <span className={`${s.status} ${kind === "bad" ? s["status-bad"] : ""}`}>
      <span className={`${s.dot} ${s[`dot-${kind}`]}`} />
      {children}
    </span>
  );
}

type ButtonProps = {
  variant?: "default" | "primary";
  icon?: IconName;
  danger?: boolean;
  to?: string;
  onClick?: () => void;
  /** 폼 제출 버튼으로 쓴다. */
  submit?: boolean;
  children: ReactNode;
};

// 따로 동작을 주지 않은 새로 고침 버튼의 기본 동작. 목업은 다시 받아 올 서버가 없어 시각만 알린다.
const refreshed = () => toast(`${new Date().toLocaleTimeString("ko-KR", { hour12: false })}에 다시 불러왔습니다. 예시 데이터라 값은 그대로입니다.`);

export function Button({ variant = "default", icon, danger, to, onClick, submit, children }: ButtonProps) {
  const cls = [s.btn, variant === "primary" ? s.btnPrimary : "", danger ? s.btnDanger : ""].join(" ");
  const body = (
    <>
      {icon && <Icon name={icon} />}
      {children}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <button type={submit ? "submit" : "button"} className={cls} onClick={onClick ?? (icon === "refresh" ? refreshed : undefined)}>
      {body}
    </button>
  );
}

/** 본문 안의 링크. 목업 단계라 대상이 없는 링크는 동작하지 않는 버튼으로 그린다. */
export function L({ to, icon, children }: { to?: string; icon?: IconName; children: ReactNode }) {
  const body = (
    <>
      {children}
      {icon && <Icon name={icon} />}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={s.link}>
        {body}
      </Link>
    );
  }
  const stop = (e: MouseEvent) => e.preventDefault();
  return (
    <button type="button" className={s.link} onClick={stop}>
      {body}
    </button>
  );
}

export const Num = ({ children }: { children: ReactNode }) => <span className={s.num}>{children}</span>;
export const Dim = ({ children }: { children: ReactNode }) => <span className={s.dim}>{children}</span>;
export const Mono = ({ children }: { children: ReactNode }) => <code className={s.mono}>{children}</code>;
export const SubTitle = ({ children }: { children: ReactNode }) => <h3 className={s.subTitle}>{children}</h3>;
export const Code = ({ children }: { children: string }) => <pre className={s.code}>{children}</pre>;
export const Actions = ({ children }: { children: ReactNode }) => <div className={s.actions}>{children}</div>;
export const Row = ({ children }: { children: ReactNode }) => <div className={s.row}>{children}</div>;

export function Note({ kind = "gray", children }: { kind?: "gray" | "blue" | "red" | "green"; children: ReactNode }) {
  return <p className={`${s.note} ${s[`note-${kind}`]}`}>{children}</p>;
}

export function Chip({ kind = "gray", children }: { kind?: "gray" | "blue" | "warn"; children: ReactNode }) {
  return <span className={`${s.chip} ${kind === "gray" ? "" : s[`chip-${kind}`]}`}>{children}</span>;
}

/** 비율 막대. label 을 주지 않으면 퍼센트를 표시한다. */
export function Bar({ value, tone = "default", label, width = 96 }: { value: number; tone?: Tone; label?: string; width?: number }) {
  return (
    <span className={s.bar}>
      <span className={s.barTrack} style={{ width }}>
        <span className={`${s.barFill} ${tone === "default" ? "" : s[`bar-${tone}`]}`} style={{ width: `${value}%` }} />
      </span>
      <span className={s.barLabel}>{label ?? `${value}%`}</span>
    </span>
  );
}

export type SliceKind = "used" | "free" | "other" | "warn";

/** MIG 슬라이스 배치도. cells 는 [슬라이스 수, 상태] 의 나열이다. */
export function SliceMap({ cells }: { cells: [number, SliceKind][] }) {
  return (
    <span className={s.slices} role="img" aria-label="슬라이스 배치">
      {cells.map(([n, kind], i) => (
        <span key={i} className={`${s.slice} ${s[`slice-${kind}`]}`} style={{ width: n * 16 + (n - 1) * 2 }} />
      ))}
    </span>
  );
}

/** 글자 없는 작은 버튼. 제목 옆에서 수정·추가 같은 동작을 연다. label 은 화면 낭독기와 툴팁에 쓰인다. */
export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick?: () => void }) {
  return (
    <button type="button" className={s.iconBtn} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

/** 링크처럼 보이는 버튼. 표 안에서 항목을 고르거나 수정 창을 열 때 쓴다. */
export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={s.linkBtn} onClick={onClick}>
      {children}
    </button>
  );
}
