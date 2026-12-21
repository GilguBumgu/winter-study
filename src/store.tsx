import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { loadState, saveNow, saveState } from './storage';
import { attachStore, onLocalChange } from './lib/sync';
import { todayISO, type ISODate } from './lib/date';
import type { AppState } from './types';

interface Store {
  state: AppState;
  /** draft를 직접 고치는 방식. 내부에서 복사본을 만든다 */
  update: (fn: (draft: AppState) => void) => void;
  replace: (s: AppState) => void;
  today: ISODate;
  toast: (msg: string) => void;
  toastMsg: string | null;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => loadState());
  const [today, setToday] = useState(todayISO());
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => { saveState(state); onLocalChange(state); }, [state]);

  // 앱을 닫거나 백그라운드로 보낼 때 바로 저장(아이패드 홈 화면 앱 대비)
  useEffect(() => {
    const flush = () => saveNow(latest.current);
    const vis = () => { if (document.visibilityState === 'hidden') flush(); else setToday(todayISO()); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', vis);
    const t = window.setInterval(() => setToday(todayISO()), 60_000);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', vis);
      window.clearInterval(t);
    };
  }, []);

  const update = useCallback((fn: (d: AppState) => void) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      return draft;
    });
  }, []);

  const replace = useCallback((s: AppState) => setState(s), []);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  // 기기 간 동기화: 다른 기기 데이터가 오면 통째로 바꾸고 바로 저장
  useEffect(() => {
    attachStore(() => latest.current, (s) => { latest.current = s; saveNow(s); setState(s); }, toast);
  }, [toast]);

  return <Ctx.Provider value={{ state, update, replace, today, toast, toastMsg }}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider 밖에서 useStore를 썼습니다.');
  return s;
}

/** 1초마다 다시 그리기(타이머·현재 시각 표시용) */
export function useNow(active = true, ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [active, ms]);
  return now;
}
