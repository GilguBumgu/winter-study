// 잠 기록: 잔 시간에 있던 일정을 깬 뒤로 밀고, 그날 안 들어가는 것은 내일부터 다시 배치한다
import { addDays, fromISO, hmToMin, weekday, type ISODate } from './date';
import { buildDay, type DayBlock, type LecItem } from './day';
import { doneSet, expectedFinish, rebuildPlan } from './planner';
import { fillEvening, hallFill, hallItem, hallSlots, isHallDay, isListDay, placeHomework, type Block } from './schedule';
import { openSlots, packHall } from './hall';
import { busyRanges } from './events';
import { pauseTimer } from './actions';
import type { AppState, CalEvent, SleepLog } from '../types';

const DAY_EDGE = 5 * 60; // 새벽 5시 전은 전날 공부에 붙는다

/** '몇 시부터 몇 시까지' → 그날 0시 기준 분. 자정을 넘기면 1440 이상, 전날 밤부터면 음수 */
export function rangeOf(from: string, to: string): { start: number; end: number } {
  let start = hmToMin(from), end = hmToMin(to);
  if (end < DAY_EDGE) end += 1440;
  if (start < DAY_EDGE && start + 1440 < end) start += 1440;
  if (start >= end) start -= 1440;
  return { start, end };
}
/** '몇 시간 잤는지 + 깬 시각' → 깬 시각에서 거꾸로 */
export function rangeBack(minutes: number, wake: string): { start: number; end: number } {
  let end = hmToMin(wake);
  if (end < DAY_EDGE) end += 1440;
  return { start: end - minutes, end };
}
/** 지금 시각(공부일 0시 기준 분, 자정 뒤는 1440 이상) */
export const minuteNow = (day: ISODate, now: number) => Math.floor((now - fromISO(day).getTime()) / 60000);

/** 자리가 모자랄 때 남기는 순서(작을수록 먼저). 매일 시험·숙제 → 수학 → 과학 → 국어 → 사회 → 워크북. 완강까지 여유가 가장 많은 사회부터 미룬다 */
const KEEP: Record<string, number> = { vocab: 0, enghw: 0, enghw2: 0, math1: 1, sci: 2, sciprob: 2, catchup: 2, kor: 3, soc: 4, mathwb: 5, review: 8 };
/** 어제 밀린 과목(prev)은 수학 바로 다음으로 올려 이틀 연속 밀리지 않게 한다 */
const keep = (b: Block, prev: Set<string>) => {
  const k = KEEP[b.key.split('~')[0]] ?? (b.key.startsWith('note') ? 3 : 6);
  return prev.has(b.key) ? 1 + k / 10 : k;
};
const TRACKS = ['sci', 'kor', 'soc', 'mathwb'];
/** 다시 넣을 곳이 없어 할 일로 남기는 것 */
const asTodo = (k: string) => k.includes('~') || k === 'vocab' || k.startsWith('enghw') || k === 'runner' || k.startsWith('note');
const isSci = (b: Block) => /^sci/.test(b.key);
const isFill = (b: Block) => b.key.startsWith('fill');

export interface SleepDraft {
  /** 오늘 안에서 시각이 바뀐 일정 */
  shifted: { label: string; from: number; to: number; minutes: number }[];
  /** 오늘 못 넣어 다른 날로 간 강 */
  moved: (LecItem & { to: ISODate | null })[];
  /** 할 일로 남긴 일정 */
  todos: { label: string; due: ISODate }[];
  /** 옮길 수 없는 일정(코칭·내 일정)과 겹침 */
  missed: string[];
  /** 줄어든 저녁 복습 시간(분) */
  lessReview: number;
  finish: { courseId: string; before: string; after: string }[];
  timerStopped: boolean;
}

/** 큐를 순서대로 놓는다. 끝나는 시각을 넘기면 null */
function place(queue: Block[], meals: Block[], fixed: { start: number; end: number }[], from: number, dayEnd: number, floor: boolean): Block[] | null {
  const taken = [...fixed];
  const free = (at: number, len: number) => {
    let st = at;
    for (let g = 0; g < 40; g++) {
      const hit = taken.find((a) => st < a.end && st + len > a.start);
      if (!hit) break;
      st = hit.end;
    }
    return st;
  };
  const out: Block[] = [], waiting = [...meals];
  let cursor = from;
  const put = (b: Block, st: number) => { const x = { ...b, start: st, end: st + b.minutes }; out.push(x); taken.push(x); cursor = x.end; };
  const eat = () => { const m = waiting.shift()!; put(m, free(Math.max(cursor, floor ? m.start : m.start - 60), m.minutes)); };
  for (const b of queue) {
    const at = () => free(floor ? Math.max(cursor, b.start) : cursor, b.minutes);
    while (waiting.length && (at() >= waiting[0].start || at() + b.minutes > waiting[0].start + (waiting[0].key === 'lunch' ? 105 : 90))) eat();
    const st = at();
    if (st + b.minutes > dayEnd) return null;
    put(b, st);
  }
  while (waiting.length) eat();
  return out;
}

const text = (f: ReturnType<typeof expectedFinish>) => (f === 'done' ? '완강' : f === 'overflow' ? '3/24 이후' : f ?? '–');

/** draft를 직접 고친다. 화면 미리보기는 복사본에 돌려서 같은 결과를 보여 준다 */
export function applySleep(d: AppState, day: ISODate, range: { start: number; end: number }, now: number, ev?: CalEvent): SleepDraft {
  const { start: a, end: e } = range;
  const old = buildDay(d, day);
  const before = { ...d, plan: structuredClone(d.plan) };
  const id = `z${now}`;
  const log: SleepLog = {
    id, date: day, start: a, end: e, events: [...busyRanges(d.events, day).map((r) => r.ev.id), ...(ev ? [ev.id] : [])], ...(ev ? { ev: ev.id } : {}),
    before: { blocks: d.dayFix?.[day] ?? null, moves: d.blockMoves[day] ?? null, plan: structuredClone(d.plan.days[day] ?? null) },
  };
  const prev = new Set((d.sleeps ?? []).filter((l) => l.date === addDays(day, -1)).flatMap((l) => l.pushed ?? []));
  const n0 = minuteNow(day, now);
  // 깨고 한참 뒤에 적었으면 지나간 시간에는 넣지 않는다
  const from = n0 > e + 15 ? Math.ceil(n0 / 5) * 5 : e;
  const dayEnd = hmToMin(d.settings.endTime || '00:00') || 1440;
  const done = (b: DayBlock) => (b.lectures.length ? b.lectures.every((x) => doneSet(d, x.courseId).has(x.n)) : !!d.blockDone[day]?.[b.key]);

  const stay: Block[] = [], queue: Block[] = [], meals: Block[] = [], early: Block[] = [], missed: string[] = [];
  const bare = (b: DayBlock): Block => { const { lectures: _l, fallback: _f, ...x } = b; void _l; void _f; return x; };
  for (const b of old) {
    const x = bare(b);
    const lost = Math.max(0, Math.min(b.end, e) - Math.max(b.start, a));
    if (b.end <= a || (!lost && b.start < from)) { stay.push(x); continue; } // 이미 지나간 칸
    if (b.kind === 'coach' || b.kind === 'event') {
      if (!lost || b.key.startsWith('ev-sleep-')) stay.push(x);
      else if (lost > b.minutes / 2) missed.push(b.label);
      else { const y = b.start < a ? { ...x, end: a } : { ...x, start: e }; stay.push({ ...y, minutes: y.end - y.start }); }
      continue;
    }
    if (b.kind === 'meal') {
      if (!lost) { meals.push(x); continue; }
      if (a - b.start >= 30) stay.push({ ...x, end: a, minutes: a - b.start });
      else if (b.end - e >= 30) stay.push({ ...x, start: e, minutes: b.end - e });
      else if (from < (b.key === 'lunch' ? 17 : 21) * 60) meals.push({ ...x, minutes: Math.min(60, b.minutes) });
      continue;
    }
    if (isFill(b)) { if (b.start < a) stay.push({ ...x, end: a, minutes: a - b.start }); continue; }
    if (done(b)) { early.push(x); continue; }
    const left = b.minutes - Math.max(0, a - b.start) - (lost ? Math.max(0, Math.min(b.end, from) - Math.max(b.start, e)) : 0);
    if (left < 10) stay.push(b.start < a ? { ...x, end: a, minutes: a - b.start } : { ...x, start: e, minutes: b.end - e });
    else queue.push({ ...x, minutes: left });
  }

  // 그대로 밀기 → 식사 1시간·과학 90분·사회 55분으로 줄여 당겨 붙이기 → 중요도 낮은 것부터 다른 날로
  const tight = (b: Block): Block => {
    const max = b.kind === 'meal' ? 60 : b.key === 'sci' ? 90 : b.key === 'soc' ? 55 : b.minutes;
    return { ...b, minutes: Math.min(b.minutes, max) };
  };
  const out: Block[] = [];
  const hall = isHallDay(day, d.settings), busy = busyRanges(d.events, day);
  let laid: Block[] | null, hwLaid: Block[] = [];
  if (hall) {
    // 독서실: 깬 뒤 남은 교시 안에만 다시 넣는다. 식사는 정해진 시각 그대로, 자다가 놓쳤으면 깬 뒤 40분
    stay.push(...meals.map((m) => (m.start >= from ? m : { ...m, start: from, end: from + 40, minutes: 40 })));
    const open = () => openSlots(hallSlots(day, d.settings, busy), [...stay, { start: 0, end: from }]);
    // 수업 전에 끝내야 하는 영어 숙제부터. 수업 전에 자리가 없으면 할 일로
    const early: Block[] = [];
    for (const b of queue.filter((x) => x.by != null)) {
      queue.splice(queue.indexOf(b), 1);
      const at = placeHomework(b, open(), -1);
      if (at) { stay.push(at); early.push(at); } else out.push(b);
    }
    hwLaid = early;
    const slots = open();
    // 나뉘어 있던 수학은 다시 하나로
    let q: Block[] = queue.filter((b) => !(b.key.includes('~') && queue.some((x) => x !== b && x.key === b.key.split('~')[0])))
      .map((b) => ({ ...b, minutes: queue.filter((x) => x === b || (!b.key.includes('~') && x.key.startsWith(`${b.key}~`))).reduce((s, x) => s + x.minutes, 0), period: undefined }));
    const items = (bs: Block[]) => bs.map(({ start: _s, end: _e, ...b }) => { void _s; void _e; return hallItem(b, b.key === 'kor' && old.find((x) => x.key === 'kor')?.lectures.length ? Math.round(b.minutes * 0.9) : undefined); });
    laid = packHall(items(q), slots);
    while (!laid && q.length) {
      const last = q.reduce((w, b) => (keep(b, prev) >= keep(w, prev) ? b : w));
      const gone = q.filter((b) => b === last || (isSci(b) && isSci(last))); // 과학 소단원은 통째로
      out.push(...gone); q = q.filter((b) => !gone.includes(b));
      laid = packHall(items(q), slots);
    }
    laid ??= [];
    // 뺀 것 중에 남은 자리에 들어가는 것은 다시 넣는다
    for (const b of out.filter((x) => x.by == null).sort((x, y) => keep(x, prev) - keep(y, prev))) {
      if (!out.includes(b)) continue;
      const set = isSci(b) ? out.filter(isSci) : [b];
      const more: Block[] = [...q, ...set].sort((x, y) => x.start - y.start), again = packHall(items(more), slots);
      if (again) { laid = again; q = more; for (const x of set) out.splice(out.indexOf(x), 1); }
    }
  } else laid = place(queue, meals, stay, from, dayEnd, true);
  if (!laid) {
    const m = meals.map(tight);
    let q = queue.map(tight);
    laid = place(q, m, stay, from, dayEnd, false);
    while (!laid && q.length) {
      const last = q.reduce((w, b) => (keep(b, prev) >= keep(w, prev) ? b : w));
      out.push(last); q = q.filter((b) => b !== last);
      laid = place(q, m, stay, from, dayEnd, false);
    }
    laid ??= [];
    // 뺀 것 중에 빈틈에 들어가는 것은 다시 넣는다
    const extra: Block[] = [];
    for (const b of [...out].sort((x, y) => keep(x, prev) - keep(y, prev))) {
      const more: Block[] = [...q, b].sort((x, y) => x.start - y.start);
      const again: Block[] | null = place(more, m, [...stay, ...extra], from, dayEnd, false);
      const tail: Block[] | null = again ? null : place([b], [], [...stay, ...laid, ...extra], from, dayEnd, false);
      if (again) { laid = again; q = more; }
      else if (tail) extra.push(...tail);
      else continue;
      out.splice(out.indexOf(b), 1);
    }
    laid = [...laid, ...extra];
  }
  const hit = (b: Block, xs: Block[]) => xs.some((x) => b.start < x.end && b.end > x.start);
  const sleepRow: Block = ev ? { key: `ev-${ev.id}-0`, label: ev.title, sub: ev.calendar ? `내 일정 · ${ev.calendar}` : '내 일정', subject: null, kind: 'event', minutes: e - a, start: a, end: e } : { key: `ev-sleep-${id}`, label: '잠', sub: durText(e - a), subject: null, kind: 'event', minutes: e - a, start: Math.max(0, a), end: e };
  const base = [...stay, ...laid, sleepRow];
  const all = [...base, ...early.filter((b) => !hit(b, base))].sort((x, y) => x.start - y.start);
  const blocks = hall ? hallFill(day, d.settings, busy, all, undefined, from) : fillEvening(day, d.settings, all, undefined, { from, all: out.length > 0 });

  // 오늘 못 넣은 강은 오늘 계획에서 빼고 내일부터 다시 배치(일요일 보충 포함)
  const gone: LecItem[] = [];
  for (const b of out) for (const it of old.filter((x) => x.key === b.key || (hall && x.key.startsWith(`${b.key}~`))).flatMap((x) => x.lectures)) if (!doneSet(d, it.courseId).has(it.n)) gone.push(it);
  const pushed = out.filter((b) => TRACKS.includes(b.key)).map((b) => b.key);
  if (pushed.length) log.pushed = pushed;
  const plan = d.plan.days[day];
  for (const it of gone) { plan[it.courseId] = plan[it.courseId].filter((n) => n !== it.n); if (!plan[it.courseId].length) delete plan[it.courseId]; }
  const tmr = addDays(day, 1), sunday = addDays(day, 7 - weekday(day));
  const todos = out.filter((b) => asTodo(b.key)).map((b) => ({ label: b.label, due: b.key === 'vocab' || b.key.startsWith('enghw') ? tmr : sunday, key: b.key }));
  for (const t of todos) d.todos.push({ id: `${id}-${t.key}`, text: `${t.label} 못 한 것`, due: t.due, done: false });

  (d.dayFix ??= {})[day] = blocks;
  for (const k of Object.keys(d.dayFix)) if (k < addDays(day, -7)) delete d.dayFix[k]; // 동기화 용량 관리
  delete d.blockMoves[day];
  for (const l of d.sleeps ?? []) if (l.date < day) delete l.before;
  d.sleeps = [...(d.sleeps ?? []), log];
  if (gone.length) d.plan = rebuildPlan(d, tmr, day);

  // 켜 둔 타이머는 잠든 시각에서 멈춘다
  const at = fromISO(day).getTime() + a * 60000;
  const timerStopped = !ev && !!d.timer?.runningSince && d.timer.runningSince < at && at < now;
  if (timerStopped) { pauseTimer(d, at); d.timer = null; }

  const firstDay = (it: LecItem) => Object.keys(d.plan.days).filter((k) => k >= tmr && d.plan.days[k][it.courseId]?.includes(it.n)).sort()[0] ?? null;
  const fills = (bs: Block[]) => bs.filter((b) => isFill(b)).reduce((s, b) => s + b.minutes, 0);
  const was = new Map(old.map((b) => [b.key, b.start]));
  return {
    shifted: [...laid, ...hwLaid].filter((b) => was.has(b.key) && was.get(b.key) !== b.start).sort((x, y) => x.start - y.start).map((b) => ({ label: b.label, from: was.get(b.key)!, to: b.start, minutes: b.minutes })),
    moved: gone.map((it) => ({ ...it, to: firstDay(it) })),
    todos: todos.map(({ label, due }) => ({ label, due })),
    missed, lessReview: Math.max(0, fills(old) - fills(blocks)), timerStopped,
    finish: gone.length ? d.courses.filter((c) => gone.some((g) => g.courseId === c.id) && !c.hidden && !c.skip && c.totalLectures).flatMap((c) => {
      const x = text(expectedFinish(before, c.id)), y = text(expectedFinish(d, c.id));
      return x === y ? [] : [{ courseId: c.id, before: x, after: y }];
    }) : [],
  };
}

/** 오늘 새로 생긴 일정: 지나간 칸은 그대로 두고, 겹친 공부만 남은 시간이나 다른 날로 옮긴다. 이미 끝난 시각이거나 오늘이 아니면 false */
export function addTodayEvent(d: AppState, ev: CalEvent, day: ISODate, now: number): boolean {
  const r = ev.busy === false || !ev.start ? undefined : busyRanges([ev], day)[0];
  if (!r || isListDay(day) || r.end <= minuteNow(day, now) || d.events.some((x) => x.id === ev.id)) return false;
  applySleep(d, day, { start: r.start, end: r.end }, now, ev);
  d.events.push(ev);
  return true;
}

/** 방금 그 일정 때문에 바꾼 시간표면 되돌린다(일정을 고치거나 지울 때) */
export function dropTodayEvent(d: AppState, id: string, day: ISODate): boolean {
  if (d.sleeps?.filter((l) => l.date === day).at(-1)?.ev !== id) return false;
  d.events = d.events.filter((x) => x.id !== id);
  undoSleep(d, day);
  return true;
}

/** 저장 전 미리보기 */
export const previewSleep = (s: AppState, day: ISODate, r: { start: number; end: number }, now: number) => applySleep(structuredClone(s), day, r, now);

/** 그날 마지막 기록만 취소할 수 있다(기록 전 시간표로 되돌림) */
export function undoSleep(d: AppState, day: ISODate) {
  const log = d.sleeps?.filter((l) => l.date === day).at(-1);
  if (!log?.before) return;
  if (log.before.blocks) (d.dayFix ??= {})[day] = log.before.blocks; else delete d.dayFix?.[day];
  if (log.before.moves) d.blockMoves[day] = log.before.moves; else delete d.blockMoves[day];
  if (log.before.plan) d.plan.days[day] = log.before.plan; else delete d.plan.days[day];
  d.todos = d.todos.filter((t) => !t.id.startsWith(`${log.id}-`));
  d.sleeps = d.sleeps!.filter((l) => l.id !== log.id);
  d.plan = rebuildPlan(d, addDays(day, 1), day);
}

export const durText = (m: number) => [Math.floor(m / 60) ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' ') || '0분';
