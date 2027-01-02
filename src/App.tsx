import { Fragment, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { StoreProvider, useNow, useStore } from './store';
import { Icon, type IconName } from './components/ui';
import Today from './views/Today';
import { InboxImport, SyncBadge } from './components/Sync';
import { HallBar, useHallNow } from './components/HallBar';
import { LessonSync } from './components/Academy';
import { MARK_SUBJECTS, markSubject } from './lib/marksubject';
import { LongSessionGuard, YtDock } from './components/Timer';

const Curriculum = lazy(() => import('./views/Curriculum'));
const Achievement = lazy(() => import('./views/Achievement'));
const Scores = lazy(() => import('./views/Scores'));
const Planner = lazy(() => import('./views/Planner'));
const StudyTime = lazy(() => import('./views/StudyTime'));
const Mark = lazy(() => import('./views/Mark'));
const Books = lazy(() => import('./views/Books'));
const Settings = lazy(() => import('./views/Settings'));

const ROUTES: { id: string; label: string; short: string; icon: IconName }[] = [
  { id: 'today', label: '오늘', short: '오늘', icon: 'today' },
  { id: 'plan', label: '계획표', short: '계획', icon: 'plan' },
  { id: 'curriculum', label: '커리큘럼', short: '강좌', icon: 'curriculum' },
  { id: 'mark', label: '채점 · 해설', short: '채점', icon: 'mark' },
  { id: 'achieve', label: '성취도', short: '성취도', icon: 'achieve' },
  { id: 'grades', label: '성적', short: '성적', icon: 'grades' },
  { id: 'time', label: '공부시간', short: '시간', icon: 'time' },
  { id: 'books', label: '교재', short: '교재', icon: 'book' },
  { id: 'settings', label: '설정', short: '설정', icon: 'settings' },
];

function parseHash(): { route: string; params: URLSearchParams } {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [route, q] = h.split('?');
  return { route: ROUTES.some((r) => r.id === route) || route === 'inbox' ? route : 'today', params: new URLSearchParams(q ?? '') };
}

/** 현재 시각(12시간제) */
export function fmt12(ts: number): { ampm: string; hm: string } {
  const d = new Date(ts);
  const h = d.getHours();
  return { ampm: h < 12 ? '오전' : '오후', hm: `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}` };
}

function TopBar() {
  const { state, update } = useStore();
  const now = useNow(true, 1000);
  const t = fmt12(now);
  const theme = state.settings.theme ?? 'system';
  const dark = document.documentElement.dataset.theme === 'dark';
  return (
    <div className="topbar">
      <time className="clock num" dateTime={new Date(now).toISOString()} aria-label={`현재 시각 ${t.ampm} ${t.hm}`}><span>{t.ampm}</span>{t.hm}</time>
      <button className="icon-btn" aria-label={dark ? '밝은 화면으로' : '어두운 화면으로'} title={theme === 'system' ? '지금은 기기 설정을 따름' : undefined}
        onClick={() => update((d) => { d.settings.theme = dark ? 'light' : 'dark'; })}>
        <Icon name={dark ? 'sun' : 'moon'} />
      </button>
    </div>
  );
}

function useTheme() {
  const { state } = useStore();
  const pref = state.settings.theme ?? 'system';
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = pref === 'dark' || (pref === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f5f5f7');
      try { localStorage.setItem('winter-study:theme', dark ? 'dark' : 'light'); } catch { /* 무시 */ }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
}

function Shell() {
  useTheme();
  const [{ route, params }, setLoc] = useState(parseHash);
  const { toastMsg } = useStore();
  const hall = useHallNow();
  const hasHall = !!hall;
  useEffect(() => { document.documentElement.classList.toggle('has-hall', hasHall); }, [hasHall]);

  useEffect(() => {
    const on = () => { setLoc(parseHash()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = useCallback((r: string) => { window.location.hash = `/${r}`; }, []);

  let view;
  switch (route) {
    case 'curriculum': view = <Curriculum go={go} />; break;
    case 'achieve': view = <Achievement />; break;
    case 'grades': view = <Scores params={params} />; break;
    case 'plan': view = <Planner key={params.toString()} params={params} go={go} />; break;
    case 'time': view = <StudyTime />; break;
    case 'mark': view = <Mark params={params} go={go} />; break;
    case 'books': view = <Books />; break;
    case 'inbox': view = <InboxImport params={params} go={go} />; break;
    case 'settings': view = <Settings go={go} params={params} />; break;
    default: view = <Today go={go} />;
  }

  return (
    <>
    {hall && <HallBar now={hall} />}
    <div className="app">
      <nav className="sidebar" aria-label="주 메뉴">
        <div className="brand"><img className="brand-mark" src={`${import.meta.env.BASE_URL}icons/logo-mark.png`} alt="" width={40} height={40} /><div>Rime<span>12/30 – 2/28 · 3/24 학평</span></div></div>
        {ROUTES.map((r) => (
          <Fragment key={r.id}>
            <button className="nav-item" aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
              <Icon name={r.icon} />{r.label}
            </button>
            {r.id === 'mark' && MARK_SUBJECTS.map((m) => (
              <button key={m.value} className="nav-sub" aria-current={route === 'mark' && markSubject(params) === m.value ? 'page' : undefined} onClick={() => go(`mark?s=${m.value}`)}>{m.label}</button>
            ))}
          </Fragment>
        ))}
        <SyncBadge />
      </nav>
      <main className="main">
        <TopBar />
        <Suspense fallback={<div className="page" aria-busy="true" />}>{view}</Suspense>
      </main>
      <nav className="tabbar" aria-label="주 메뉴">
        {ROUTES.map((r) => (
          <button key={r.id} className="tab" aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
            <Icon name={r.icon} /><span>{r.short}</span>
          </button>
        ))}
      </nav>
      <LongSessionGuard />
      <LessonSync />
      <YtDock />
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
