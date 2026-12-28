import { Children, isValidElement, useEffect, useId, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { Link } from "react-router";
import { isMock } from "@/api/client";
import { FilterScope } from "./data";
import { Icon } from "./primitives";
import s from "./ui.module.css";

type PageProps = {
  title: string;
  crumb?: {
    to: string;
    label: string;
  };
  /** 화면의 값이 언제 수집된 것인지. 생략하면 "2분 전", false 면 표시하지 않는다(설정·이력 화면). */
  collected?: string | false;
  /** 데이터센터부터 이 화면의 대상까지의 경로. */
  trail?: { label: string; to?: string }[];
  actions?: ReactNode;
  children: ReactNode;
};

/** 화면 한 장의 틀: 제목 줄과 본문. */
export function Page({ title, crumb, trail, actions, collected = isMock ? "2분 전" : false, children }: PageProps) {
  useEffect(() => {
    document.title = `${title} · GPU Manager`;
  }, [title]);
  return (
    <>
      {trail && (
        <nav className={s.trail} aria-label="위치">
          {trail.map((t, i) => (
            <span key={i} className={s.trailItem}>
              {i > 0 && <Icon name="chevron_right" className={s.crumbSep} />}
              {t.to ? <Link to={t.to}>{t.label}</Link> : <span aria-current="location">{t.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className={`${s.pageHead} ${trail ? s.pageHeadTrail : ""}`}>
        <div className={s.pageTitle}>
          {crumb && (
            <>
              <Link to={crumb.to} className={s.crumb}>
                {crumb.label}
              </Link>
              <Icon name="chevron_right" className={s.crumbSep} />
            </>
          )}
          <h1>{title}</h1>
        </div>
        <div className={s.actions}>
          {collected && (
            <span className={s.fresh} title="수집 주기 30초. 5분 넘게 갱신되지 않으면 주의로 표시합니다.">
              <span className={s.freshDot} />
              {`마지막 수집 ${collected}`}
            </span>
          )}
          {actions}
        </div>
      </div>
      <FilterScope>{children}</FilterScope>
    </>
  );
}

type PanelProps = { title?: string; actions?: ReactNode; label?: string; children: ReactNode };

export function Panel({ title, actions, label, children }: PanelProps) {
  return (
    <section className={s.panel} aria-label={label}>
      {title &&
        (actions ? (
          <div className={s.panelHead}>
            <h2 className={s.panelTitle}>{title}</h2>
            <div className={s.actions}>{actions}</div>
          </div>
        ) : (
          <h2 className={s.panelTitle}>{title}</h2>
        ))}
      <FilterScope>{children}</FilterScope>
    </section>
  );
}

export const Stack = ({ children }: { children: ReactNode }) => <div className={s.stack}>{children}</div>;

/** 본문 + 오른쪽 보조 패널. 폭이 좁으면 보조 패널이 아래로 내려간다. */
export function Split({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className={s.split}>
      <div className={s.splitMain}>{children}</div>
      <div className={s.splitSide}>{side}</div>
    </div>
  );
}

export function Grid({ minWidth = 320, children }: { minWidth?: number; children: ReactNode }) {
  return (
    <div className={s.grid} style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${minWidth}px, 100%), 1fr))` }}>
      {children}
    </div>
  );
}

type TabProps = { label: string; actions?: ReactNode; children: ReactNode };

/** TabPanel 안에서 탭 하나를 정의한다. 직접 그려지지 않고 TabPanel 이 읽어 간다. */
export function Tab(_props: TabProps) {
  return null;
}

/** 같은 대상을 다루는 패널 여러 개를 한 장으로 묶고 탭으로 전환한다. */
/** index · onIndex 를 주면 바깥에서 탭을 바꿀 수 있다(예: 표에서 고른 항목의 탭 열기). */
export function TabPanel({ children, index: given, onIndex }: { children: ReactNode; index?: number; onIndex?: (index: number) => void }) {
  const tabs = Children.toArray(children).filter((c): c is ReactElement<TabProps> => isValidElement(c));
  const [own, setOwn] = useState(0);
  const index = given ?? own;
  const setIndex = (i: number) => {
    setOwn(i);
    onIndex?.(i);
  };
  const id = useId();
  const current = tabs[Math.min(index, tabs.length - 1)];
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (index + step + tabs.length) % tabs.length;
    setIndex(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };
  return (
    <section className={s.panel}>
      <div className={s.tabBar}>
        <div className={s.tabs} role="tablist" onKeyDown={onKey}>
          {tabs.map((t, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-selected={t === current}
              aria-controls={`${id}-panel`}
              tabIndex={t === current ? 0 : -1}
              className={`${s.tab} ${t === current ? s.tabOn : ""}`}
              onClick={() => setIndex(i)}
            >
              {t.props.label}
            </button>
          ))}
        </div>
        {current.props.actions && <div className={s.actions}>{current.props.actions}</div>}
      </div>
      <div className={s.tabBody} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tabs.indexOf(current)}`}>
        <FilterScope key={current.props.label}>{current.props.children}</FilterScope>
      </div>
    </section>
  );
}
