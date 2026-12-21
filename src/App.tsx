import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { StoreProvider, useStore } from './store';
import { Icon, type IconName } from './components/ui';
import Today from './views/Today';
import { SyncBadge } from './components/Sync';

const Curriculum = lazy(() => import('./views/Curriculum'));
const Achievement = lazy(() => import('./views/Achievement'));
const Planner = lazy(() => import('./views/Planner'));
const StudyTime = lazy(() => import('./views/StudyTime'));
const Books = lazy(() => import('./views/Books'));
const Settings = lazy(() => import('./views/Settings'));

const ROUTES: { id: string; label: string; short: string; icon: IconName }[] = [
  { id: 'today', label: '오늘', short: '오늘', icon: 'today' },
  { id: 'plan', label: '계획표', short: '계획', icon: 'plan' },
  { id: 'curriculum', label: '커리큘럼', short: '강좌', icon: 'curriculum' },
  { id: 'achieve', label: '성취도', short: '성취도', icon: 'achieve' },
  { id: 'time', label: '공부시간', short: '시간', icon: 'time' },
  { id: 'books', label: '교재', short: '교재', icon: 'book' },
  { id: 'settings', label: '설정', short: '설정', icon: 'settings' },
];

function parseHash(): { route: string; params: URLSearchParams } {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [route, q] = h.split('?');
  return { route: ROUTES.some((r) => r.id === route) ? route : 'today', params: new URLSearchParams(q ?? '') };
}

function Shell() {
  const [{ route, params }, setLoc] = useState(parseHash);
  const { toastMsg } = useStore();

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
    case 'plan': view = <Planner key={params.toString()} params={params} go={go} />; break;
    case 'time': view = <StudyTime />; break;
    case 'books': view = <Books />; break;
    case 'settings': view = <Settings go={go} params={params} />; break;
    default: view = <Today go={go} />;
  }

  return (
    <div className="app">
      <nav className="sidebar" aria-label="주 메뉴">
        <div className="brand">겨울방학 공부 관리<span>12/30 – 2/28 · 3/24 학평</span></div>
        {ROUTES.map((r) => (
          <button key={r.id} className="nav-item" aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
            <Icon name={r.icon} />{r.label}
          </button>
        ))}
        <SyncBadge />
      </nav>
      <main className="main">
        <Suspense fallback={<div className="page" aria-busy="true" />}>{view}</Suspense>
      </main>
      <nav className="tabbar" aria-label="주 메뉴">
        {ROUTES.map((r) => (
          <button key={r.id} className="tab" aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
            <Icon name={r.icon} /><span>{r.short}</span>
          </button>
        ))}
      </nav>
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
