import { Toasts } from "@/components/actions";
import { Suspense, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { Icon } from "@/components";
import { isMock } from "@/api/client";
import { isLivePath } from "./live";
import { isActive, nav, type NavGroup } from "./nav";
import { ScopeProvider } from "./scope";
import { AlertBell, GlobalSearch, RoleSwitch } from "./HeaderTools";
import { ScopePicker } from "./ScopePicker";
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
          {/* 실제 서버에 연결된 빌드에서는 노드 화면만 실제 데이터다. 나머지는 예시 데이터임을 계속 알린다. */}
          <span className={s.badge}>{isMock || !isLivePath(pathname) ? "예시 데이터" : "실제 데이터"}</span>
        </Link>
        <ScopePicker />
        <GlobalSearch />
        <AlertBell />
        <RoleSwitch />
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
