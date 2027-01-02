// 하루 블록에 '오늘 할 강의 번호'를 붙이는 계산
import { isProbOf, mathMinutesFor, mustKeys, originMinutes, sciMinutesFor } from './planner';
import { dayBlocks, isListDay, splitLectures, type Block } from './schedule';
import type { AppState, Course } from '../types';
import type { ISODate } from './date';
import { busyRanges } from './events';

export interface LecItem { courseId: string; n: number }

export interface DayBlock extends Block {
  lectures: LecItem[];
  /** 강의가 없을 때 보여줄 대체 안내 */
  fallback?: string;
}

function fallbackText(state: AppState, b: Block): string | undefined {
  const byId = (id: string) => state.courses.find((c) => c.id === id) as Course | undefined;
  if (b.track === 'kor-ksr') {
    return '기출 복습';
  }
  if (b.track === 'kor-ydj') {
    return '언어 복습';
  }
  if (b.track === 'soc') {
    const c = byId('ajg-real-concept');
    return c && (!c.released || !c.totalLectures) ? '진짜 개념이다 강 수 입력 대기' : '개념 복습 · 문제 풀이';
  }
  if (b.track === 'math') return '오답 · 워크북';
  if (b.track === 'mathwb') return '오답 정리 · 틀린 문제 다시 풀기';
  if (b.track === 'sci') return '문제편 · 복습';
  if (b.kind === 'catchup') return '밀린 강의 없음 · 수학 오답';
  return undefined;
}

/** 그날까지 워크북(실모 포함)을 하나도 시작하지 않는 날 */
function beforeWorkbook(state: AppState, date: ISODate): boolean {
  const ids = new Set(state.courses.filter((c) => c.track === 'mathwb').map((c) => c.id));
  for (const id of ids) if (Object.keys(state.progress[id]?.done ?? {}).length) return false;
  return !Object.entries(state.plan.days).some(([d, v]) => d <= date && Object.keys(v).some((id) => ids.has(id)));
}

/** 잠 기록으로 다시 짠 시간표 + 그 뒤에 바뀐 것(직접 옮긴 시간, 새로 넣거나 지운 내 일정) */
function fixedBlocks(state: AppState, date: ISODate, fix: Block[]): Block[] {
  const evs = busyRanges(state.events, date);
  const has = new Set(evs.map((r) => r.ev.id));
  const idOf = (k: string) => k.replace(/^ev-/, '').replace(/-\d+$/, '');
  const seen = new Set((state.sleeps ?? []).filter((l) => l.date === date).flatMap((l) => l.events ?? []));
  const added = evs.filter((r) => !seen.has(r.ev.id)).map((r): Block => ({ key: `ev-${r.ev.id}-9`, label: r.ev.title, sub: r.ev.calendar ? `내 일정 · ${r.ev.calendar}` : '내 일정', subject: null, kind: 'event', minutes: r.end - r.start, start: r.start, end: r.end }));
  const off = state.events.some((e) => e.lesson === 'cancel' && e.date === date), les = new Set(evs.map((r) => `coach-${r.ev.id}`));
  return [...fix
    .filter((b) => b.kind !== 'coach' || (b.key === 'coach' ? !off : les.has(b.key)))
    .filter((b) => b.kind !== 'event' || b.key.startsWith('ev-sleep-') || has.has(idOf(b.key)))
    .map((b) => { const m = state.blockMoves[date]?.[b.key]; return typeof m === 'number' ? { ...b, start: m, end: m + b.minutes, moved: true } : b; })
    .filter((b) => b.kind === 'event' || !added.some((r) => b.start < r.end && b.end > r.start)), ...added].sort((x, y) => x.start - y.start);
}

export function buildDay(state: AppState, date: ISODate): DayBlock[] {
  const plan = state.plan.days[date] ?? {};
  const fix = state.dayFix?.[date];
  const blocks = fix ? fixedBlocks(state, date, fix) : dayBlocks(date, state.settings, state.blockMoves[date], state.events, { mathMinutes: mathMinutesFor(state, plan), noWorkbook: beforeWorkbook(state, date), korMinutes: originMinutes(state, plan), must: mustKeys(state, plan), sci: sciMinutesFor(state, plan) });
  const byId = new Map(state.courses.map((c) => [c.id, c]));
  const items: LecItem[] = [];
  for (const [cid, ns] of Object.entries(plan)) for (const n of ns) items.push({ courseId: cid, n });

  const out: DayBlock[] = blocks.map((b) => ({ ...b, lectures: [] }));
  const catchup = out.find((b) => b.kind === 'catchup');
  const used = new Set<LecItem>();

  // 트랙별로 묶어서 해당 블록에 배치
  const trackBlocks = new Map<string, DayBlock[]>();
  for (const b of out) if (b.kind === 'track' && b.track) trackBlocks.set(b.track, [...(trackBlocks.get(b.track) ?? []), b]);
  for (const [track, bs] of trackBlocks) {
    // 두 국어 시간을 같이 쓰는 강좌(Origin)는 그날 있는 국어 블록으로
    const mine = items.filter((it) => { const c = byId.get(it.courseId); return c?.track === track || (track.startsWith('kor') && (!!c?.bothUntil || (c?.track === 'kor-ksr' && !trackBlocks.has('kor-ksr')))); });
    mine.forEach((it) => used.add(it));
    const probs = bs.filter((b) => b.key.startsWith('sciprob'));
    if (probs.length) {
      // 과학: 개념 강은 강의 칸에, 문제편 강은 문제편 칸에
      const isP = (it: LecItem) => isProbOf(byId.get(it.courseId)!, state.progress[it.courseId], it.n);
      const con = bs.filter((b) => !probs.includes(b)).sort((a, b) => a.start - b.start);
      const parts = splitLectures(mine.filter((it) => !isP(it)), con);
      for (const b of con) b.lectures = parts.get(b.key) ?? [];
      probs[0].lectures = mine.filter((it) => isP(it) || !con.length);
      if (con[0]) con[0].sub = '소단원 하나 끝까지';
    } else if (bs.length > 1 && bs.every((b) => b.split)) {
      const parts = splitLectures(mine, [...bs].sort((a, b) => a.start - b.start));
      for (const b of bs) b.lectures = parts.get(b.key) ?? [];
    } else {
      bs[0].lectures = mine;
      if (track === 'kor-ydj' && mine.length && mine.every((it) => byId.get(it.courseId)?.track === 'kor-ksr')) bs[0].label = '김승리';
    }
  }
  // 다시 짠 날: 미리 끝내서 칸이 없어진 강은 따로 붙이지 않는다
  const rest = items.filter((it) => !used.has(it) && !(fix && state.progress[it.courseId]?.done[it.n]));
  if (rest.length) {
    if (catchup) catchup.lectures = rest;
    else {
      // 블록이 없는 트랙의 강은 첫 블록 뒤에 '추가'로
      const first = out.find((b) => b.kind !== 'meal');
      if (first) first.lectures = [...first.lectures, ...rest];
    }
  }
  for (const b of out) if (b.key === 'math1' && b.lectures.some((it) => byId.get(it.courseId)?.setMinutes)) {
    b.label = '수학 킥오프'; b.sub = '소단원 하나 끝까지 · 강의 → 본책 문제';
  }
  for (const b of out) if (b.key.startsWith('math1~') && !b.lectures.length) b.sub = '이어서 · 본책 문제';
  for (const b of out) if (!b.lectures.length && !b.key.includes('~')) b.fallback = fallbackText(state, b);
  // 목록만 있는 날에는 밀린 강의가 있을 때만 그 줄을 보여 준다
  return isListDay(date) ? out.filter((b) => b.kind !== 'catchup' || b.lectures.length) : out;
}

export function groupByCourse(items: LecItem[]): { courseId: string; ns: number[] }[] {
  const m = new Map<string, number[]>();
  for (const it of items) m.set(it.courseId, [...(m.get(it.courseId) ?? []), it.n]);
  return [...m].map(([courseId, ns]) => ({ courseId, ns }));
}
