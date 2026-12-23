import { Toasts } from "@/components/actions";
import { Suspense, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { Icon } from "@/components";
import { datacenters, useInfra } from "@/mocks/infra";
import { isActive, nav, type NavGroup } from "./nav";
import { ScopeProvider, useScope, zonesOf } from "./scope";
import s from "./shell.module.css";

function Group({ group, pathname }: { group: NavGroup; pathname: string }) {
  const hasActive = group.items.some((it) => isActive(it, pathname));
  const [toggled, setToggled] = useState<boolean | null>(null);
  // 사용자가 직접 접거나 펴지 않았다면, 현재 화면이 속한 그룹만 펼친다.
  const open = toggled ?? hasActive;

  if (group.items.length === 1) {
    const only = group.items[0];
    const on = isActive(only, pathname);
    return (
      <Link to={only.to} className={`${s.item} ${on ? s.itemOn : ""}`} aria-current={on ? "page" : undefined}>
        <Icon name={group.icon} />
        {group.label}
      </Link>
    );
  }
  return (
    <>
      <button type="button" className={`${s.item} ${open ? s.itemOpen : ""}`} aria-expanded={open} onClick={() => setToggled(!open)}>
        <Icon name={group.icon} />
        <span className={s.itemLabel}>{group.label}</span>
        <Icon name={open ? "expand_less" : "expand_more"} className={s.chevron} />
      </button>
      {open &&
        group.items.map((it) => {
          const on = isActive(it, pathname);
          return (
            <Link key={it.to} to={it.to} className={`${s.sub} ${on ? s.subOn : ""}`} aria-current={on ? "page" : undefined}>
              {it.label}
            </Link>
          );
        })}
    </>
  );
}

/** 조회 범위 선택. 고른 값은 데이터센터·Host 화면의 목록을 좁힌다. */
function ScopeSelect() {
  const scope = useScope();
  useInfra();
  return (
    <div className={s.scope}>
      <label className={s.scopeField}>
        <span>데이터센터</span>
        <select value={scope.datacenter} onChange={(e) => scope.setDatacenter(e.target.value)}>
          <option value="all">전체</option>
          {datacenters.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <label className={s.scopeField}>
        <span>구역</span>
        <select value={scope.zone} onChange={(e) => scope.setZone(e.target.value)}>
          <option value="all">전체</option>
          {zonesOf(scope.datacenter).map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** 헤더, 왼쪽 메뉴, 본문 영역. 모든 화면이 이 틀 안에 그려진다. */
export default function AppShell() {
  return (
    <ScopeProvider>
      <Shell />
    </ScopeProvider>
  );
}

function Shell() {
  const { pathname } = useLocation();
  return (
    <div className={s.shell}>
      <header className={s.header}>
        <Link to="/" className={s.brand}>
          <Icon name="memory_alt" />
          GPU Manager
          <span className={s.badge}>예시 데이터</span>
        </Link>
        <ScopeSelect />
        <div className={s.user}>
          <Icon name="account_circle" />
          운영자
        </div>
      </header>
      <div className={s.body}>
        <nav className={s.nav} aria-label="주 메뉴">
          {nav.map((g) => (
            <Group key={`${g.label}:${g.items.some((it) => isActive(it, pathname))}`} group={g} pathname={pathname} />
          ))}
        </nav>
        <main className={s.main}>
          <Suspense fallback={<p className={s.loading}>화면을 불러오는 중입니다.</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <div id="dialog-root" />
      <Toasts />
    </div>
  );
}
