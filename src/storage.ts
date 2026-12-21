// 저장 계층: localStorage 전용. 나중에 동기화를 붙일 때는 이 파일만 바꾸면 된다.
import {
  BOOKS, COURSES, DEFAULT_SETTINGS, INITIAL_DONE, INITIAL_SITE_PERCENT, SEED_DATE, TODOS,
} from './data/seed';
import { buildBaseline, rebuildPlan } from './lib/planner';
import { todayISO } from './lib/date';
import type { AppState, CourseProgress } from './types';

const KEY = 'winter-study:v1';

export function createInitialState(): AppState {
  const progress: Record<string, CourseProgress> = {};
  for (const c of COURSES) {
    progress[c.id] = { done: {}, sitePercent: INITIAL_SITE_PERCENT[c.id] ?? null };
    const n = INITIAL_DONE[c.id] ?? 0;
    for (let i = 1; i <= n; i++) progress[c.id].done[i] = SEED_DATE;
    if (INITIAL_SITE_PERCENT[c.id] != null) {
      progress[c.id].siteCheckedAt = '2026-12-21T11:50:00+09:00';
      progress[c.id].siteSource = c.platform === 'mimac' ? 'mimac' : 'megastudy';
    }
  }
  const settings = { ...DEFAULT_SETTINGS };
  const courses = COURSES.map((c) => ({ ...c }));
  const base: AppState = {
    version: 1,
    createdAt: new Date().toISOString(),
    courses,
    progress,
    plan: { generatedAt: '', from: SEED_DATE, days: {}, overflow: {}, criticalFirst: false },
    baseline: {},
    blockDone: {},
    blockMoves: {},
    sessions: [],
    timer: null,
    vocab: {},
    books: BOOKS.map((b) => ({ ...b })),
    todos: TODOS.map((t) => ({ ...t })),
    settings,
  };
  base.baseline = buildBaseline(courses, base, settings);
  const from = todayISO() < SEED_DATE ? SEED_DATE : todayISO();
  base.plan = rebuildPlan(base, from);
  return base;
}

export function isValidState(x: unknown): x is AppState {
  const s = x as AppState;
  return !!s && s.version === 1 && Array.isArray(s.courses) && !!s.progress && !!s.plan && !!s.settings;
}

/** 저장된 상태에 새 버전의 seed 항목(새 강좌·교재·할 일)이 빠져 있으면 채운다 */
function migrate(s: AppState): AppState {
  const ids = new Set(s.courses.map((c) => c.id));
  for (const c of COURSES) if (!ids.has(c.id)) { s.courses.push({ ...c }); s.progress[c.id] ??= { done: {} }; }
  const bids = new Set(s.books.map((b) => b.id));
  for (const b of BOOKS) if (!bids.has(b.id)) s.books.push({ ...b });
  const tids = new Set(s.todos.map((t) => t.id));
  for (const t of TODOS) if (!tids.has(t.id)) s.todos.push({ ...t });
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.blockMoves ??= {};
  s.blockDone ??= {};
  s.vocab ??= {};
  s.sessions ??= [];
  return s;
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidState(parsed)) return migrate(parsed);
    }
  } catch (e) {
    console.warn('저장된 데이터를 읽지 못해 처음 상태로 시작합니다.', e);
  }
  return createInitialState();
}

let saveTimer: number | undefined;
export function saveState(s: AppState): void {
  // 타이머처럼 자주 바뀌는 값도 있으니 아주 짧게 모아서 저장
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveNow(s), 120);
}

export function saveNow(s: AppState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch (e) {
    console.error('저장 실패(저장 공간 부족일 수 있음)', e);
    return false;
  }
}

export function clearState(): void {
  localStorage.removeItem(KEY);
}

export function exportJSON(s: AppState): string {
  return JSON.stringify({ kind: 'winter-study-backup', exportedAt: new Date().toISOString(), state: s }, null, 2);
}

/** 다른 기기에서 받은 상태를 검사하고 이 버전에 맞게 채운다 */
export function normalizeState(x: unknown): AppState | null {
  return isValidState(x) ? migrate(x) : null;
}

/** 백업 JSON이면 상태를, 아니면 null */
export function parseBackup(text: string): AppState | null {
  const obj = JSON.parse(text);
  const st = obj?.kind === 'winter-study-backup' ? obj.state : obj;
  return isValidState(st) ? migrate(st) : null;
}
