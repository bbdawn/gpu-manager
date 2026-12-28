import { Select } from "./select";
import {
  Children,
  createContext,
  useCallback,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "react-router";
import { Icon, Status, type StatusKind } from "./primitives";
import { useRole, VIEW_ONLY } from "./session";
import type { IconName } from "./icons";
import s from "./ui.module.css";

export type Column = { name: string; weight: number; align?: "right" };

/** 한 행의 글자와 상태 종류. 필터와 검색이 이 값으로 행을 고른다. */
export type RowInfo = { text: string; kinds: string[] };
type RowTest = (row: RowInfo) => boolean;
type FilterState = { test: RowTest | null; set: (test: RowTest | null) => void };

const FilterContext = createContext<FilterState>({ test: null, set: () => {} });

/** Toolbar 의 필터·검색이 같은 범위 안의 DataTable 에 적용되게 한다. Page, Panel, 탭 본문이 각각 범위가 된다. */
export function FilterScope({ children }: { children: ReactNode }) {
  const [test, setTest] = useState<RowTest | null>(null);
  // set 은 한 번만 만든다. test 가 바뀔 때마다 새로 만들면 Toolbar 의 효과가 다시 돌아 끝없이 갱신된다.
  const set = useCallback((t: RowTest | null) => setTest(() => t), []);
  const value = useMemo(() => ({ test, set }), [test, set]);
  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

function collect(node: ReactNode, out: RowInfo) {
  Children.forEach(node, (child) => {
    if (typeof child === "string" || typeof child === "number") out.text += ` ${child}`;
    else if (isValidElement<{ children?: ReactNode; kind?: string; label?: string }>(child)) {
      if (child.type === Status && child.props.kind) out.kinds.push(child.props.kind);
      if (typeof child.props.label === "string") out.text += ` ${child.props.label}`;
      collect(child.props.children, out);
    }
  });
}

const rowInfo = (row: ReactNode[]): RowInfo => {
  const out: RowInfo = { text: "", kinds: [] };
  row.forEach((cell) => collect(cell, out));
  return out;
};

type DataTableProps = {
  columns: Column[];
  /** 행마다 셀의 배열. 첫 셀이 행 머리글이 된다. */
  rows: ReactNode[][];
  minWidth?: number;
  selected?: number;
  /** 행을 눌러 고를 수 있게 한다. 인자는 rows 에서의 위치다. */
  onSelect?: (index: number) => void;
  /** 한 페이지의 행 수. 기본 10. */
  pageSize?: number;
  /** 여러 행을 골라 한 번에 처리하는 작업. 주면 맨 앞에 체크박스 열이 생긴다. */
  bulk?: BulkAction;
  /** 불러오는 중이거나 수집에 실패했을 때. 행 대신 그 상태를 보여준다. */
  state?: "loading" | "error";
  onRetry?: () => void;
};

export type BulkAction = {
  label: string;
  danger?: boolean;
  /** 고를 수 없는 행은 이유를 돌려준다. */
  disabled?: (index: number) => string | false;
  onRun: (indexes: number[], clear: () => void) => void;
};

const pageSizes = [10, 20, 50];
const STACK_BELOW = 520;

/**
 * 정렬·필터·페이지는 서버가 처리한다. 이 표는 받은 행을 그리기만 한다.
 * 자리가 minWidth 보다 좁아지면 여백과 글자를 줄이고 셀 안에서 줄을 바꿔 표 형태를 유지한다.
 * 휴대폰 폭(STACK_BELOW 미만)에서만 행마다 "항목: 값" 목록으로 바뀐다.
 */
export function DataTable({ columns, rows: givenRows, minWidth = 720, selected, onSelect, pageSize = 10, bulk, state: given, onRetry }: DataTableProps) {
  // 목업에서는 주소에 ?state=empty|loading|error 를 붙여 각 상태의 모습을 볼 수 있다.
  const [urlParams] = useSearchParams();
  const demo = urlParams.get("state");
  const state = given ?? (demo === "loading" || demo === "error" ? demo : undefined);
  const allRows = state || demo === "empty" ? [] : givenRows;
  const [picked, setPicked] = useState<number[]>([]);
  const viewer = useRole() === "viewer";
  // 행이 늘거나 줄면 위치가 달라지므로 선택을 비운다.
  useEffect(() => setPicked([]), [allRows.length]);
  const total = columns.reduce((n, c) => n + c.weight, 0);
  const { test } = useContext(FilterContext);
  // 필터를 거친 뒤에도 선택과 onSelect 가 원래 위치를 쓰도록 위치를 함께 들고 다닌다.
  const rows = allRows.map((row, index) => ({ row, index })).filter(({ row }) => !test || test(rowInfo(row)));
  const [size, setSize] = useState(pageSize);
  const [pageNo, setPageNo] = useState(0);
  useEffect(() => setPageNo(0), [test]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pageNo, pages - 1);
  const first = page * size;
  const shown = rows.slice(first, first + size);
  // 본문 영역의 목록 표에는 건수와 페이지 이동을 항상 보여주고, 보조 열의 작은 표에는 한 페이지를 넘을 때만 보여준다.
  const pager = minWidth >= 700 || rows.length > size;
  const wrap = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<"full" | "tight" | "stacked">("full");
  const stacked = fit === "stacked";
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => setFit(el.clientWidth < Math.min(minWidth, STACK_BELOW) ? "stacked" : el.clientWidth < minWidth ? "tight" : "full");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [minWidth]);
  const cls = (i: number) => (columns[i].align && !stacked ? s.right : undefined);
  const body = (cell: ReactNode) => (stacked ? <span className={s.cellBody}>{cell}</span> : cell);
  const pickable = rows.filter(({ index }) => !bulk?.disabled?.(index)).map(({ index }) => index);
  const allPicked = pickable.length > 0 && pickable.every((i) => picked.includes(i));
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  return (
    <div className={s.tableFrame}>
      {bulk && picked.length > 0 && (
        <div className={s.bulkBar} role="region" aria-label="선택한 항목">
          <strong>{`${picked.length}건 선택`}</strong>
          <button
            type="button"
            className={`${s.bulkRun} ${bulk.danger ? s.bulkDanger : ""}`}
            disabled={viewer}
            title={viewer ? VIEW_ONLY : undefined}
            onClick={() => bulk.onRun(picked, () => setPicked([]))}
          >
            {bulk.label}
          </button>
          <button type="button" className={s.linkBtn} onClick={() => setPicked([])}>
            선택 해제
          </button>
        </div>
      )}
      <div className={s.tableWrap} ref={wrap}>
        <table className={`${s.table} ${stacked ? s.tableStacked : fit === "tight" ? s.tableTight : ""}`}>
          <thead>
            <tr>
              {bulk && (
                <th scope="col" className={s.checkCell}>
                  <input
                    type="checkbox"
                    aria-label="이 페이지에서 고를 수 있는 행 모두 선택"
                    checked={allPicked}
                    disabled={pickable.length === 0}
                    onChange={() => setPicked(allPicked ? [] : pickable)}
                  />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.name} scope="col" className={c.align ? s.right : undefined} style={{ width: `${(c.weight * 100) / total}%` }}>
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={columns.length + (bulk ? 1 : 0)} className={s.empty}>
                  {state === "loading" ? (
                    "불러오는 중입니다."
                  ) : state === "error" ? (
                    <span className={s.emptyError} role="alert">
                      <strong>값을 수집하지 못했습니다.</strong>
                      <span>노드 접속 상태를 확인한 뒤 다시 시도해 주세요. 이전에 수집한 값은 보여주지 않습니다.</span>
                      <button type="button" className={s.linkBtn} onClick={onRetry ?? (() => location.reload())}>
                        다시 시도
                      </button>
                    </span>
                  ) : allRows.length ? (
                    "조건에 맞는 항목이 없습니다."
                  ) : (
                    <span className={s.emptyError}>
                      <strong>표시할 항목이 없습니다.</strong>
                      <span>아직 등록되거나 수집된 항목이 없습니다.</span>
                    </span>
                  )}
                </td>
              </tr>
            )}
            {shown.map(({ row, index }) => (
              <tr
                key={index}
                className={[index === selected ? s.selected : "", onSelect ? s.pickable : ""].join(" ").trim() || undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-selected={onSelect ? index === selected : undefined}
                onClick={onSelect ? () => onSelect(index) : undefined}
                onKeyDown={onSelect ? (e) => e.key === "Enter" && onSelect(index) : undefined}
              >
                {bulk && (
                  <td className={s.checkCell} onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label="행 선택"
                      checked={picked.includes(index)}
                      disabled={!!bulk.disabled?.(index)}
                      title={bulk.disabled?.(index) || undefined}
                      onChange={() => toggle(index)}
                    />
                  </td>
                )}
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className={cls(i)} data-label={columns[i].name}>
                      {body(cell)}
                    </th>
                  ) : (
                    <td key={i} className={cls(i)} data-label={columns[i].name}>
                      {body(cell)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager && (
        <div className={s.pager}>
          <span className={s.pagerCount}>{rows.length > size ? `총 ${rows.length}건 중 ${first + 1}–${first + shown.length}` : `총 ${rows.length}건`}</span>
          <Select
            size="sm"
            label="페이지당 행 수"
            value={String(size)}
            onChange={(v) => {
              setSize(Number(v));
              setPageNo(0);
            }}
            options={[...new Set([pageSize, ...pageSizes])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n}개씩` }))}
          />
          <nav className={s.pagerNav} aria-label="페이지">
            <button type="button" className={s.pagerBtn} aria-label="이전 페이지" disabled={page === 0} onClick={() => setPageNo(page - 1)}>
              <Icon name="chevron_right" className={s.flip} />
            </button>
            {Array.from({ length: pages }, (_, i) => i)
              .filter((i) => i === 0 || i === pages - 1 || Math.abs(i - page) <= 1)
              .map((i, k, list) => (
                <span key={i} className={s.pagerNav}>
                  {k > 0 && i - list[k - 1] > 1 && <span className={s.pagerGap}>…</span>}
                  <button
                    type="button"
                    className={`${s.pagerBtn} ${i === page ? s.pagerOn : ""}`}
                    aria-current={i === page ? "page" : undefined}
                    onClick={() => setPageNo(i)}
                  >
                    {i + 1}
                  </button>
                </span>
              ))}
            <button type="button" className={s.pagerBtn} aria-label="다음 페이지" disabled={page >= pages - 1} onClick={() => setPageNo(page + 1)}>
              <Icon name="chevron_right" />
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}

export function KV({ items, labelWidth = 112 }: { items: [string, ReactNode][]; labelWidth?: number }) {
  return (
    <dl className={s.kv} style={{ gridTemplateColumns: `${labelWidth}px minmax(0, 1fr)` }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Tile = { label: string; value: string; kind?: StatusKind; sub?: string };

export function Tiles({ items, minWidth = 150 }: { items: Tile[]; minWidth?: number }) {
  return (
    <section className={s.tiles} aria-label="요약">
      {items.map((t) => (
        <div key={t.label} className={s.tile} style={{ flexBasis: minWidth }}>
          <span className={s.tileLabel}>
            {t.kind && <span className={`${s.dot} ${s[`dot-${t.kind}`]}`} />}
            {t.label}
          </span>
          <span className={s.tileRow}>
            <span className={s.tileValue}>{t.value}</span>
            {t.sub && <span className={s.tileSub}>{t.sub}</span>}
          </span>
        </div>
      ))}
    </section>
  );
}

export type CheckState = "ok" | "bad" | "skip" | "warn";
const checkIcon: Record<CheckState, IconName> = { ok: "check", bad: "close", skip: "remove", warn: "priority_high" };

export function Checklist({ items }: { items: { state: CheckState; text: ReactNode; sub?: string }[] }) {
  return (
    <ol className={s.checklist}>
      {items.map((it, i) => (
        <li key={i}>
          <Icon name={checkIcon[it.state]} className={s[`check-${it.state}`]} />
          <span className={s.checkBody}>
            {it.text}
            {it.sub && <span className={s.checkSub}>{it.sub}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export type StepState = "done" | "now" | "todo" | "fail";
const stepIcon: Record<StepState, IconName> = { done: "check_circle", now: "pending", todo: "radio_button_unchecked", fail: "error" };

/** 작업 흐름의 단계: 사전 검사 → 승인 → 실행 → 사후 검증. */
export function Steps({ items }: { items: { label: string; state: StepState; sub: string }[] }) {
  return (
    <ol className={s.steps}>
      {items.map((it, i) => (
        <li key={it.label} className={`${s.step} ${it.state === "now" ? s.stepNow : ""}`} aria-current={it.state === "now" ? "step" : undefined}>
          <Icon name={stepIcon[it.state]} className={s[`step-${it.state}`]} />
          <span className={s.checkBody}>
            <span className={s.stepLabel}>
              {i + 1}. {it.label}
            </span>
            <span className={s.checkSub}>{it.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 표 위의 검색창과 필터. 목업에서는 선택 상태만 바뀐다. */
type ChipMatch = (row: RowInfo) => boolean;

const needsAttention: ChipMatch = (r) => r.kinds.some((k) => k === "warn" || k === "bad");

/** 필터 칩의 기본 뜻: "전체"는 모두, 주의·장애 류는 상태로, 나머지는 칩 글자가 행에 있는지로 고른다. */
function chipTest(label: string): ChipMatch | null {
  if (label.startsWith("전체")) return null;
  if (/확인 필요|주의|장애|문제|오류/.test(label)) return needsAttention;
  const word = label.replace(/만$/, "");
  return (r) => r.text.includes(word);
}

type ToolbarProps = {
  placeholder?: string;
  chips: string[];
  right?: ReactNode;
  /** 칩의 기본 뜻과 다르게 고를 때 칩 이름별로 조건을 준다. */
  match?: Record<string, ChipMatch>;
};

/** 검색 칸과 필터 칩. 같은 범위(FilterScope)의 표를 좁힌다. 실제 API 에서는 이 값이 조회 조건이 된다. */
export function Toolbar({ placeholder, chips, right, match }: ToolbarProps) {
  // 필터와 검색어를 주소에 담아 둔다. 다른 화면에 다녀오거나 주소를 공유해도 같은 조건이 유지된다.
  const [params, setParams] = useSearchParams();
  const active = Math.max(0, chips.indexOf(params.get("f") ?? ""));
  const query = params.get("q") ?? "";
  const write = (key: "f" | "q", value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const setActive = (i: number) => write("f", i === 0 ? "" : chips[i]);
  const setQuery = (q: string) => write("q", q);
  const { set } = useContext(FilterContext);
  const id = useId();
  const chip = chips[active];
  const matchRef = useRef(match);
  matchRef.current = match;
  useEffect(() => {
    const byChip = matchRef.current?.[chip] ?? chipTest(chip);
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    set(byChip || words.length ? (r) => (!byChip || byChip(r)) && words.every((w) => r.text.toLowerCase().includes(w)) : null);
    return () => set(null);
  }, [chip, query, set]);
  return (
    <div className={s.toolbar}>
      {placeholder && (
        <>
          <label htmlFor={id} className="sr-only">
            검색
          </label>
          <input id={id} type="search" className={s.search} placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} />
        </>
      )}
      {chips.map((c, i) => (
        <button key={c} type="button" className={`${s.filter} ${i === active ? s.filterOn : ""}`} aria-pressed={i === active} onClick={() => setActive(i)}>
          {c}
        </button>
      ))}
      {right && (
        <>
          <span className={s.spacer} />
          {right}
        </>
      )}
    </div>
  );
}
