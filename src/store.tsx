import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { loadProblem, loadState, saveNow, saveState } from './storage';
import { studyDay } from './lib/studyday';
import { applyAway } from './lib/actions';
import { deviceId } from './lib/device';
import { attachStore, onLocalChange } from './lib/sync';
import { type ISODate } from './lib/date';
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
  const [today, setToday] = useState(() => studyDay(Date.now()));
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => { saveState(state); onLocalChange(state); }, [state]);

  // 앱을 닫거나 백그라운드로 보낼 때 바로 저장(아이패드 홈 화면 앱 대비)
  useEffect(() => {
    const flush = () => saveNow(latest.current);
    const mine = (s: AppState) => !!s.timer?.runningSince && (!s.timer.device || s.timer.device === deviceId());
    // 자리 비움: 이 기기에서 켠 타이머만, 화면을 벗어난 시각을 적어 두고 돌아왔을 때 판정
    const vis = () => {
      if (document.visibilityState === 'hidden') {
        if (mine(latest.current)) {
          const s = structuredClone(latest.current); s.timer!.hiddenAt = Date.now();
          latest.current = s; setState(s);
        }
        flush();
      } else {
        setToday(studyDay(Date.now()));
        if (latest.current.timer?.hiddenAt && mine(latest.current)) {
          setState((prev) => { const s = structuredClone(prev); applyAway(s, Date.now(), s.settings.idlePauseSec); return s; });
        }
      }
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', vis);
    const t = window.setInterval(() => setToday(studyDay(Date.now())), 60_000);
    // 앱을 닫았다 다시 열었을 때도 자리 비움 판정
    if (latest.current.timer?.hiddenAt && mine(latest.current)) setState((prev) => { const s = structuredClone(prev); applyAway(s, Date.now(), s.settings.idlePauseSec); return s; });
    // 9시간 경고용 '마지막으로 본 시각'(5분에 한 번만 기록)
    const seen = () => {
      const t = latest.current.timer;
      if (t?.runningSince && mine(latest.current) && Date.now() - (t.lastSeen ?? 0) > 300_000) setState((prev) => { const s = structuredClone(prev); if (s.timer) s.timer.lastSeen = Date.now(); return s; });
    };
    window.addEventListener('pointerdown', seen);
    window.addEventListener('keydown', seen);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', vis);
      window.clearInterval(t);
      window.removeEventListener('pointerdown', seen);
      window.removeEventListener('keydown', seen);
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
    toastTimer.current = window.setTimeout(() => setToastMsg(null), Math.max(2400, msg.length * 70));
  }, []);

  useEffect(() => { if (loadProblem) toast(loadProblem); }, [toast]);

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

/** 1초마다 다시 그리기(타이머·현재 시각 표시용). anchor를 주면 그 시각부터 정확히 ms 단위로 넘어갈 때 맞춰 그린다(숫자가 두 칸씩 뛰지 않게) */
export function useNow(active = true, ms = 1000, anchor = 0): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    let t = 0;
    const wait = () => { const past = (((Date.now() - anchor) % ms) + ms) % ms; t = window.setTimeout(() => { setNow(Date.now()); wait(); }, ms - past + 4); };
    wait();
    return () => window.clearTimeout(t);
  }, [active, ms, anchor]);
  return now;
}
