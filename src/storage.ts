// 저장 계층: localStorage 전용. 나중에 동기화를 붙일 때는 이 파일만 바꾸면 된다.
import {
  AFTERSCHOOL, BOOKS, COURSES, DEFAULT_SETTINGS, INITIAL_DONE, INITIAL_SITE_PERCENT, PERIOD, SEED_DATE, TODOS,
} from './data/seed';
import { buildBaseline, doneSet, rebuildPlan } from './lib/planner';
import { addDays, todayISO } from './lib/date';
import { HALL_FROM } from './lib/schedule';
import { studyDay } from './lib/studyday';
import type { AppState, Course, CourseProgress } from './types';

const KEY = 'winter-study:v1';

export function createInitialState(): AppState {
  const progress: Record<string, CourseProgress> = {};
  for (const c of COURSES) {
    progress[c.id] = { done: {}, sitePercent: INITIAL_SITE_PERCENT[c.id] ?? null };
    const n = INITIAL_DONE[c.id] ?? 0;
    for (let i = 1; i <= n; i++) progress[c.id].done[i] = SEED_DATE;
    if (c.probLectures) progress[c.id].prob = Object.fromEntries(c.probLectures.map((x) => [x, true as const]));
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
    events: [],
    news: [],
    // 새로 만든 데이터는 이미 최신 기준이라 고침을 다시 적용할 필요 없음
    patches: PATCHES.map(([id]) => id),
    settings,
  };
  base.baseline = buildBaseline(courses, base, settings);
  const from = todayISO() < PERIOD.start ? PERIOD.start : todayISO();
  base.plan = rebuildPlan(base, from);
  return base;
}

export function isValidState(x: unknown): x is AppState {
  const s = x as AppState;
  return !!s && s.version === 1 && Array.isArray(s.courses) && !!s.progress && !!s.plan && !!s.settings;
}

/** [이름, 강좌들, 다시 가져올 칸] — 12/21: 워크북 소단원, 문풀 골라 듣기 */
const PATCHES: [string, string[], (keyof Course)[]][] = [
  ['wb-units-1221', ['kickoff-wb-algebra', 'kickoff-wb-calc1', 'kickoff-wb-stat'], ['totalLectures', 'unit', 'labels', 'note']],
  ['kor-1221', ['ksr-origin'], ['skip', 'note']],
  ['frame-open-1227', ['ksr-frame-dokjak', 'ksr-frame-lit'], ['openDate']],
  ['origin-1228', ['ksr-origin'], ['totalLectures', 'avgMinutes', 'openDate', 'order', 'mode', 'optional', 'skip', 'bothUntil', 'lecMinutes', 'note']],
  ['counts-1228', ['ksr-frame-dokjak', 'ksr-frame-lit', 'ydj-chongron', 'ajg-real-concept'], ['name', 'totalLectures', 'avgMinutes', 'released', 'perDay', 'after', 'endDate', 'note']],
  ['reenroll-1223', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat', 'jnb-master'], ['endDate']],
  ['idea-count-1222', ['idea-algebra', 'idea-calc1', 'idea-stat'], ['totalLectures']],
  ['wb-units-1221b', ['kickoff-wb-calc1', 'kickoff-wb-stat'], ['totalLectures', 'unit', 'labels', 'note']],
  ['prob-site-1222', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat', 'jnb-master'], ['probLectures']],
  ['prob-jnb-1223', ['jnb-master'], ['probLectures']],
  ['prob-1221', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat', 'jnb-master'], ['selective']],
  ['selective-1221', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat', 'jnb-master'], ['setMinutes', 'selective', 'note']],
  ['afterschool-0104', [], []],
  ['kickoff-unit-1229', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat', 'runner'], ['selective', 'note']],
  ['day-10-24', ['kickoff-algebra', 'kickoff-calc1', 'kickoff-stat'], ['selective']],
  ['origin-first-1229', ['ksr-origin', 'ksr-frame-dokjak', 'ksr-frame-lit'], ['bothUntil', 'after', 'note']],
  ['clear-1229', [], []],
  ['drop-ajg-start-1230', [], []],
  ['audit-1230', ['kickoff-stat', 'crossout', 'ajg-real-concept'], ['critical', 'uploads', 'note']],
  ['crossout-weekly-1230', ['crossout'], ['uploads', 'note']],
  ['sunday-note-1230', [], []],
  ['hall-0102', [], []],
  ['hall-0102b', [], []],
  ['vocab-first-0102', [], []],
  ['sci-unit-0102', [], []],
];

/** 저장된 상태에 새 버전의 seed 항목(새 강좌·교재·할 일)이 빠져 있으면 채운다 */
function migrate(s: AppState): AppState {
  const ids = new Set(s.courses.map((c) => c.id));
  let added = false;
  for (const c of COURSES) if (!ids.has(c.id)) { s.courses.push({ ...c }); s.progress[c.id] ??= { done: {} }; if (c.track) added = true; }
  const bids = new Set(s.books.map((b) => b.id));
  for (const b of BOOKS) if (!bids.has(b.id)) s.books.push({ ...b });
  const tids = new Set(s.todos.map((t) => t.id));
  for (const t of TODOS) if (!tids.has(t.id)) s.todos.push({ ...t });
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.blockMoves ??= {};
  s.blockDone ??= {};
  s.vocab ??= {};
  s.sessions ??= [];
  s.events ??= [];
  s.news ??= [];
  // 이미 저장된 강좌에 바뀐 기준을 한 번씩 반영(사용자가 직접 바꾼 강 수·진도는 건드리지 않음)
  s.patches ??= [];
  let onlyHall = !added;
  let originNew = false, rebase = false, fromToday = false;
  for (const [id, cids, fields] of PATCHES) {
    if (s.patches.includes(id)) continue;
    for (const cid of cids) {
      const seed = COURSES.find((c) => c.id === cid);
      const cur = s.courses.find((c) => c.id === cid);
      if (!seed || !cur) continue;
      for (const f of fields) (cur as unknown as Record<string, unknown>)[f] = (seed as unknown as Record<string, unknown>)[f];
      if (fields.includes('totalLectures') && cur.totalLectures != null) {
        const p = s.progress[cid];
        if (p) for (const n of Object.keys(p.done)) if (Number(n) > cur.totalLectures) delete p.done[Number(n)];
      }
      // 사이트 강의 목록에서 확인한 문풀 강을 '문풀 강' 표시로(사용자가 표시한 것은 그대로 둠)
      if ((id === 'prob-site-1222' || id === 'prob-jnb-1223') && seed.probLectures) {
        const p = (s.progress[cid] ??= { done: {} });
        p.prob ??= {};
        for (const n of seed.probLectures) p.prob[n] = true;
      }
      // '안 들을 강'으로 표시했던 강은 '문풀 강' 표시로 옮김(완강·계획에 다시 포함)
      if (id === 'prob-1221') {
        const p = s.progress[cid];
        if (p?.skip) { p.prob ??= {}; for (const n of Object.keys(p.skip)) p.prob[Number(n)] = true; delete p.skip; }
      }
    }
    if (id === 'origin-1228') {
      // 사이트에서 1강은 아직 안 들은 상태라, 처음에 넣어 둔 1강 완료 표시만 지움
      const p = s.progress['ksr-origin'];
      if (p?.done[1] === SEED_DATE) delete p.done[1];
      for (const t of s.todos) if (['mega-repass', 'ajg-count', 'frame-dokjak-count', 'frame-lit-count', 'release-check'].includes(t.id)) t.done = true;
      originNew = true;
    }
    if (id === 'afterschool-0104') for (const e of AFTERSCHOOL) if (!s.events.some((x) => x.id === e.id)) s.events.push({ ...e });
    if (id === 'kickoff-unit-1229') {
      for (const e of s.events) if (e.series === 'afterschool-w1') { e.start = AFTERSCHOOL[0].start; e.end = AFTERSCHOOL[0].end; delete e.note; }
      // 강기본 삭제
      s.courses = s.courses.filter((c) => c.id !== 'kmc-gangibon');
      delete s.progress['kmc-gangibon'];
      for (const days of [s.plan.days, s.baseline]) for (const v of Object.values(days)) delete v['kmc-gangibon'];
      delete s.plan.overflow['kmc-gangibon'];
      rebase = true;
    }
    if (id === 'day-10-24') {
      rebase = true;
      // 하루 공부 10:00–24:00, 방과후는 실제 수업 시각으로
      s.settings.startTime = DEFAULT_SETTINGS.startTime;
      for (const e of s.events) if (e.series === 'afterschool-w1') { e.start = AFTERSCHOOL[0].start; e.end = AFTERSCHOOL[0].end; }
    }
    if (id === 'hall-0102' || id === 'hall-0102b') {
      // 예전 시간표에서 옮겨 둔 시각은 교시와 안 맞으니 지운다
      for (const d of Object.keys(s.blockMoves)) if (d >= HALL_FROM) delete s.blockMoves[d];
      for (const e of AFTERSCHOOL) if (!s.events.some((x) => x.id === e.id)) s.events.push({ ...e });
      rebase = true;
    } else if (id === 'sci-unit-0102') {
      rebase = true;
      // 오늘 과학이 소단원 중간에서 끊겨 있으면 문제편까지 이어 붙인다
      const t = studyDay(Date.now()), c = s.courses.find((x) => x.id === 'jnb-master'), ns = s.plan.days[t]?.['jnb-master'];
      if (c && ns?.length) {
        const end = (c.probLectures ?? []).find((n) => n >= Math.max(...ns)) ?? c.totalLectures ?? 0;
        for (let n = Math.max(...ns) + 1; n <= end; n++) if (!s.progress[c.id]?.done[n]) ns.push(n);
      }
    } else if (id === 'vocab-first-0102') rebase = true;
    else onlyHall = false;
    if (id === 'origin-first-1229' || id === 'crossout-weekly-1230') rebase = true;
    if (id === 'audit-1230') {
      for (const t of s.todos) { const x = TODOS.find((y) => y.id === t.id); if (x && t.detail && /(요|니다)\./.test(t.detail)) t.detail = x.detail; }
      rebase = true;
    }
    if (id === 'drop-ajg-start-1230') {
      // 수강 취소한 강좌
      s.courses = s.courses.filter((c) => c.id !== 'ajg-start');
      delete s.progress['ajg-start'];
      for (const days of [s.plan.days, s.baseline]) for (const v of Object.values(days)) delete v['ajg-start'];
      delete s.plan.overflow['ajg-start'];
    }
    if (id === 'clear-1229') {
      // 12/29까지의 계획·일정을 지운다(강의 체크·공부시간·시험 기록은 그대로)
      for (const days of [s.plan.days, s.baseline, s.blockMoves]) for (const d of Object.keys(days)) if (d < PERIOD.start) delete days[d];
      s.events = s.events.filter((e) => (e.endDate ?? e.date) >= PERIOD.start);
      rebase = true;
      // 지운 날에 못 들은 강이 순서대로 들어가게, 오늘 체크한 강이 없으면 오늘부터 다시 짠다
      const t = studyDay(Date.now());
      fromToday = t >= PERIOD.start && !Object.values(s.progress).some((p) => Object.values(p.done).includes(t));
    }
    if (id === 'sunday-note-1230') {
      // 통합과학 범위는 전 범위로 확인됨
      s.todos = s.todos.filter((t) => t.id !== 'sci-range' || t.done);
      for (const b of s.books) if (b.id === 'jnb800' && b.note?.includes('일요일 실모용')) b.note = b.note.replace(' · 일요일 실모용', '');
    }
    s.patches.push(id);
    added = true;
  }
  // 계획에 들어가는 새 강좌(워크북·실모 등)나 기준이 바뀌면 오늘부터 계획을 다시 짠다
  // 오늘 이미 체크한 강이 화면에서 사라지지 않게, 오늘은 그대로 두고 내일부터
  if (added) {
    const t = studyDay(Date.now());
    if (rebase) {
      // 하루 분량 기준이 바뀌었으니 주간 목표도 지금 진도에서 다시 잡는다
      s.baselineInitial = Object.fromEntries(s.courses.map((c) => [c.id, doneSet(s, c.id).size]));
      s.baseline = buildBaseline(s.courses, s, s.settings, t < PERIOD.vacationStart ? PERIOD.vacationStart : t);
    }
    if (originNew) {
      // 오늘 국어 시간부터 바로 들어가게 오늘 계획에 Origin만 더함
      const ns = rebuildPlan(s, t).days[t]?.['ksr-origin'];
      if (ns) (s.plan.days[t] ??= {})['ksr-origin'] = ns;
    }
    const next = addDays(t, 1);
    // 독서실 시간표는 1/2부터. 그 전 계획은 그대로 둔다
    s.plan = rebuildPlan(s, fromToday ? t : onlyHall && next < HALL_FROM ? HALL_FROM : next, t);
  }
  return s;
}

/** 마지막 loadState에서 저장 데이터가 깨져 있었는지(화면에 안내) */
export let loadProblem: string | null = null;

export function loadState(): AppState {
  loadProblem = null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch (e) {
    loadProblem = '저장소 접근 불가(개인정보 보호 모드 확인) · 기록 저장 안 될 수 있음';
    console.warn(e);
  }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (isValidState(parsed)) return migrate(parsed);
      throw new Error('형식이 맞지 않음');
    } catch (e) {
      console.warn('저장된 데이터를 읽지 못해 처음 상태로 시작합니다.', e);
      try { localStorage.setItem(`${KEY}:broken`, raw); } catch { /* 공간 부족 */ }
      loadProblem = '저장 데이터 손상으로 초기 상태 시작 · 원본 별도 보관 · 백업 가져오기로 복구 가능';
    }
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
