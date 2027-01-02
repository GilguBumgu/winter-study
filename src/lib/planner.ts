// 강의 배치(계획 생성)와 자동 재배치
import { addDays, diffDays, eachDay, weekday, type ISODate } from './date';
import { dayBlocks, dayType, hasHomework, homeworkPlan, isFullDay, isHallDay, templateFor, type DayType } from './schedule';
import { busyRanges } from './events';
import { INITIAL_DONE, PERIOD } from '../data/seed';
import type { AppState, CalEvent, Course, CourseProgress, Plan, PlanDays, Settings, TrackId } from '../types';

export const TRACKS: TrackId[] = ['math', 'mathwb', 'sci', 'soc', 'kor-ksr', 'kor-ydj'];
export const TRACK_NAME: Record<TrackId, string> = {
  math: '수학', mathwb: '수학 워크북·실모', sci: '통합과학', soc: '통합사회', 'kor-ksr': '국어(김승리)', 'kor-ydj': '국어(유대종)',
};

interface Item { courseId: string; n: number }

export function isPlannable(c: Course): boolean {
  return !!c.track && !c.hidden && !c.skip && !c.upcoming && !c.noLectures && c.released && !!c.totalLectures;
}

export function isCritical(c: Course, n: number, s: Settings): boolean {
  if (!c.critical) return false;
  if (c.critical === 'all') return true;
  if (c.critical === 'setting') return n <= s.ideaStatPermUpTo;
  return n <= c.critical;
}

/** 6장 '밀렸을 때 우선순위' (숫자가 작을수록 먼저) */
export function priorityOf(c: Course, n: number, s: Settings): number {
  if (c.subject === 'math' && isCritical(c, n, s)) return 1;
  if (c.id === 'jnb-master') return 2;
  if (c.subject === 'soc') return 3;
  if (c.subject === 'kor') return 4;
  return 5;
}

/** 끝낸 강 + 안 듣기로 한 강(골라 듣는 문풀·해설) */
export function doneSet(state: Pick<AppState, 'progress'>, id: string): Set<number> {
  const p = state.progress[id];
  return new Set([...Object.keys(p?.done ?? {}), ...Object.keys(p?.skip ?? {})].map(Number));
}

function available(c: Course, n: number, d: ISODate): boolean {
  if (c.openDate && d < c.openDate) return false;
  if (c.availableLectures != null && n > c.availableLectures) return false;
  if (c.uploads && n > c.uploads.perWeek * (Math.floor(diffDays(c.uploads.from, d) / 7) + 1)) return false;
  return true;
}

function fixedCap(track: TrackId, type: DayType, s: Settings, baselineMode: boolean, d: ISODate): number {
  const pre = d < PERIOD.vacationStart;
  if (track === 'math') {
    if (isFullDay(type)) return pre && baselineMode ? 0 : Math.max(1, s.mathSetsPerDay ?? 1) * 2;
    if (type === 'school') return baselineMode ? 0 : 1;
    if (type === 'semester') return 1;
    return 0;
  }
  if (track === 'mathwb') {
    // 워크북은 본강 속도에 맞춘다: 본강 세트 하나 = 워크북 소단원 하나. 종일 공부하는 날만
    if (isFullDay(type)) return pre && baselineMode ? 0 : Math.max(1, s.mathSetsPerDay ?? 1);
    return 0;
  }
  if (track === 'sci') {
    if (isFullDay(type)) return pre && baselineMode ? 0 : s.sciPerDay;
    if (type === 'school') return baselineMode ? 0 : 1;
    if (type === 'semester') return 1;
    return 0;
  }
  return 0;
}

function spreadEligible(track: TrackId, d: ISODate): boolean {
  const type = dayType(d);
  if (!isFullDay(type) && type !== 'semester') return false;
  const w = weekday(d);
  if (track === 'soc') return true;
  if (track === 'kor-ksr') return w === 2 || w === 4 || w === 5;
  if (track === 'kor-ydj') return w === 1 || w === 3 || w === 6;
  return false;
}

export interface GenerateOptions {
  from: ISODate;
  to?: ISODate;
  baselineMode?: boolean;
  /** 일요일 보충 판단용 기준 계획 */
  baseline?: PlanDays;
  baselineInitial?: Record<string, number>;
  criticalFirst?: boolean;
  /** 이미 다른 날(오늘 등)에 잡혀 있어 다시 넣지 않을 강 'id#n' */
  exclude?: Set<string>;
  /** 내 일정: 겹친 블록의 강은 다른 날로 */
  events?: CalEvent[];
  /** 잠 기록으로 다시 짠 날: 남은 칸에만 넣는다 */
  dayFix?: AppState['dayFix'];
}

export interface GenerateResult {
  days: PlanDays;
  overflow: Record<string, number[]>;
  criticalFirst: boolean;
}

function buildQueues(courses: Course[], state: Pick<AppState, 'progress'>, s: Settings, criticalFirst: boolean, exclude?: Set<string>) {
  const queues = Object.fromEntries(TRACKS.map((t) => [t, [] as Item[]])) as Record<TrackId, Item[]>;
  const ordered = courses.filter(isPlannable).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const c of ordered) {
    const done = doneSet(state, c.id);
    for (let n = 1; n <= (c.totalLectures ?? 0); n++) if (!done.has(n) && !exclude?.has(`${c.id}#${n}`)) queues[c.track!].push({ courseId: c.id, n });
  }
  if (criticalFirst) {
    const byId = new Map(courses.map((c) => [c.id, c]));
    const crit = queues.math.filter((i) => isCritical(byId.get(i.courseId)!, i.n, s));
    const rest = queues.math.filter((i) => !isCritical(byId.get(i.courseId)!, i.n, s));
    queues.math = [...crit, ...rest];
  }
  return queues;
}

/** 기준 계획에서 강좌별로 'd까지 누적 몇 강'을 빠르게 구하는 함수 */
export function baselineCounter(baseline: PlanDays, initial: Record<string, number> = INITIAL_DONE) {
  const dates = Object.keys(baseline).sort();
  const perCourse = new Map<string, ISODate[]>();
  for (const d of dates) {
    for (const [cid, ns] of Object.entries(baseline[d])) {
      const arr = perCourse.get(cid) ?? [];
      for (let i = 0; i < ns.length; i++) arr.push(d);
      perCourse.set(cid, arr);
    }
  }
  return (cid: string, d: ISODate): number | null => {
    const arr = perCourse.get(cid);
    if (!arr) return null;
    let k = 0;
    while (k < arr.length && arr[k] <= d) k++;
    return (initial[cid] ?? 0) + k;
  };
}

/**
 * 수학 본강 하루 분량(분).
 * 킥오프: 한 번(개념 1강 + 본책 문제)에 2시간, 후반부는 2시간 30분. 문풀 강이 뒤에 없는 개념 강도 본책은 풀므로 한 번으로 친다.
 * 그 밖의 수학 강좌는 세트(2강)당 settings.mathSetMinutes(기본 165분).
 */
export function mathMinutesFor(state: Pick<AppState, 'courses' | 'progress' | 'settings'>, plan: Record<string, number[]>): number | undefined {
  let total = 0;
  for (const [cid, ns] of Object.entries(plan)) {
    const c = state.courses.find((x) => x.id === cid);
    if (!c || c.track !== 'math') continue;
    const per = (n: number) => {
      if (c.setMinutes) {
        const half = (c.totalLectures ?? 0) / 2;
        return (n > half ? c.setMinutes[1] : c.setMinutes[0]) / 2;
      }
      return (state.settings.mathSetMinutes ?? 165) / 2;
    };
    const prob = (n: number) => !!(state.progress[cid]?.prob?.[n] ?? c.probLectures?.includes(n));
    for (const n of ns) total += per(n) * (c.setMinutes && !prob(n) && !ns.some((x) => x > n && prob(x)) ? 2 : 1);
  }
  return total > 0 ? Math.round(total / 5) * 5 : undefined;
}

/** 통합과학 소단원 하나: 개념 강은 배속 반영한 길이, 문제편은 풀이 + 필요한 해설까지 1시간 */
export function sciMinutesFor(state: Pick<AppState, 'courses' | 'progress' | 'settings'>, plan: Record<string, number[]>): { concept: number; prob: number } | undefined {
  for (const [id, ns] of Object.entries(plan)) {
    const c = state.courses.find((x) => x.id === id);
    if (c?.track !== 'sci' || !c.probLectures?.length || !ns.length) continue;
    const concept = ns.filter((n) => !isProbOf(c, state.progress[id], n)).length;
    return { concept: Math.round((concept * (c.avgMinutes ?? 50)) / (state.settings.speed || 1) / 5) * 5, prob: 60 };
  }
  return undefined;
}
/** 문풀(문제편) 강인지: 직접 표시한 것 우선, 없으면 사이트 강의 목록 기준 */
export const isProbOf = (c: Course, p: CourseProgress | undefined, n: number) => !!(p?.prob?.[n] ?? c.probLectures?.includes(n));

/** 강 길이를 아는 국어 강의(Origin)의 그날 분량(분, 배속 반영) */
export function originMinutes(state: Pick<AppState, 'courses' | 'settings'>, plan: Record<string, number[]>): number | undefined {
  let m = 0;
  for (const [cid, ns] of Object.entries(plan)) {
    const c = state.courses.find((x) => x.id === cid);
    if (c?.bothUntil && c.lecMinutes) for (const n of ns) m += (c.lecMinutes[n - 1] ?? 0) / (state.settings.speed || 1);
  }
  return m ? Math.ceil(m / 5) * 5 : undefined;
}

/** 그날 강이 배정된 칸 */
export function mustKeys(state: Pick<AppState, 'courses'>, plan: Record<string, number[]>): string[] {
  return Object.keys(plan).filter((id) => plan[id].length).map((id) => {
    const t = state.courses.find((c) => c.id === id)?.track;
    return t === 'math' ? 'math1' : t?.startsWith('kor') ? 'kor' : t ?? '';
  });
}

export function generatePlan(
  courses: Course[], state: Pick<AppState, 'progress'>, s: Settings, opt: GenerateOptions,
): GenerateResult {
  const to = opt.to ?? PERIOD.planEnd;
  const criticalFirst = !!opt.criticalFirst;
  const queues = buildQueues(courses, state, s, criticalFirst, opt.exclude);
  const byId = new Map(courses.map((c) => [c.id, c]));
  const days: PlanDays = {};
  const lastDay = new Map<string, ISODate>();
  const assignedCount = new Map<string, number>();
  const target = s.spreadTarget;
  const counter = opt.baseline ? baselineCounter(opt.baseline, opt.baselineInitial) : null;

  const put = (d: ISODate, it: Item) => {
    (days[d] ??= {});
    (days[d][it.courseId] ??= []).push(it.n);
    assignedCount.set(it.courseId, (assignedCount.get(it.courseId) ?? 0) + 1);
    lastDay.set(it.courseId, d);
  };

  // 강좌별 마지막 배치일(완강 판단용)
  /** d 전날까지 그 강좌를 다 마쳤는지(이미 들은 것 + 계획에 넣은 것) */
  const finishedBefore = (cid: string, d: ISODate): boolean => {
    const c = byId.get(cid);
    if (!c || !isPlannable(c)) return true;
    const left = TRACKS.some((t) => queues[t].some((x) => x.courseId === cid));
    if (left) return false;
    const last = lastDay.get(cid);
    return !last || last < d;
  };
  const gateOk = (c: Course, d: ISODate) =>
    (!c.after || finishedBefore(c.after, d)) && (!c.until || !finishedBefore(c.until, d)) && (!c.weekdays || c.weekdays.includes(weekday(d)));

  // 같은 강좌 안에서는 순서대로만 꺼낸다(앞 강이 막히면 그 강좌는 그날 건너뜀)
  const take = (track: TrackId, d: ISODate, cap: number, filter: (c: Course) => boolean) => {
    const q = queues[track];
    const blocked = new Set<string>();
    let taken = 0;
    for (let i = 0; i < q.length && taken < cap; ) {
      const it = q[i];
      const c = byId.get(it.courseId)!;
      if (blocked.has(c.id) || !filter(c)) { i++; continue; }
      if (!available(c, it.n, d)) { blocked.add(c.id); i++; continue; }
      put(d, it);
      q.splice(i, 1);
      taken++;
    }
    return taken;
  };

  // 두 국어 시간을 같이 쓰는 강좌: 그날 국어 블록 길이에 맞춰 강의 시간으로 담는다(조금 넘는 건 허용)
  const takeShared = (track: TrackId, d: ISODate): number => {
    const q = queues['kor-ksr'];
    const i = q.findIndex((x) => byId.get(x.courseId)!.bothUntil);
    if (i < 0) return 0;
    const c = byId.get(q[i].courseId)!;
    if ((c.openDate && d < c.openDate) || (d >= c.bothUntil! && track !== 'kor-ydj')) return 0;
    const slot = templateFor(d).find((b) => b.track === track);
    if (!slot) return 0;
    // 워크북을 시작하기 전 종일 공부하는 날은 워크북 시간까지 써서 2시간쯤, 방과후 등 일정이 있는 날은 원래 국어 시간만큼
    const roomy = isFullDay(dayType(d)) && !finishedBefore('kickoff-algebra', d) && !(!opt.baselineMode && busyRanges(opt.events, d).length);
    // 독서실은 한 교시(100분) 안에 끝나게. 오후만 쓰는 날은 75분, 영어 숙제까지 있으면 50분
    const out = !opt.baselineMode && (busyRanges(opt.events, d).length > 0 || !!homeworkPlan(d, opt.events));
    const cap = isHallDay(d, s) && isFullDay(dayType(d)) ? (out ? (hasHomework(d, opt.events) ? 50 : 75) : roomy ? 100 : slot.minutes * 1.4) : roomy ? 125 : slot.minutes * 1.4;
    const len = (n: number) => (c.lecMinutes?.[n - 1] ?? c.avgMinutes ?? 60) / (s.speed || 1);
    let used = 0, got = 0;
    while (q[i]?.courseId === c.id) {
      const m = len(q[i].n);
      // 마지막에 15분도 안 남으면(완강 인사 등) 하루를 더 쓰지 않고 같이 듣는다
      const rest = q.reduce((a, x) => (x.courseId === c.id ? a + len(x.n) : a), 0);
      if (got && used + m > cap && rest > 15) break;
      put(d, q[i]); q.splice(i, 1); used += m; got++;
    }
    return got;
  };

  // spread 트랙: 목표일까지 남은 '해당 요일' 수
  const eligibleLeft = (track: TrackId, d: ISODate) => {
    let n = 0;
    for (const x of eachDay(d, target)) if (spreadEligible(track, x)) n++;
    return n;
  };

  // 묶음 꺼내기: 수학 = 한 강좌의 연속 2강(개념+문풀) 세트, 과학 = 소단원 하나(소단원 끝 강까지)
  const takeChunk = (track: TrackId, d: ISODate, size: (c: Course, first: number) => number) => {
    const q = queues[track];
    const blocked = new Set<string>();
    for (let i = 0; i < q.length; i++) {
      const c = byId.get(q[i].courseId)!;
      if (blocked.has(c.id)) continue;
      if (!available(c, q[i].n, d)) { blocked.add(c.id); continue; }
      const want = size(c, q[i].n);
      let got = 0;
      while (got < want && i < q.length && q[i].courseId === c.id && available(c, q[i].n, d)) {
        put(d, q[i]); q.splice(i, 1); got++;
      }
      return got;
    }
    return 0;
  };
  // 킥오프: 한 번에 소단원 하나를 끝까지(개념 강 전부 + 바로 뒤 문풀 강). 개념이 2강이어도 나누지 않는다
  const isProb = (c: Course, n: number) => !!(state.progress[c.id]?.prob?.[n] ?? c.probLectures?.includes(n));
  const mathSize = (c: Course, first: number) => {
    if (!c.setMinutes) return 2;
    const total = c.totalLectures ?? first;
    let end = first;
    while (end < total && !isProb(c, end)) end++;
    while (end < total && isProb(c, end + 1)) end++;
    return end - first + 1;
  };
  const unitSize = (c: Course, first: number) => {
    const ends = (c.unitEnds ?? []).filter((e) => e >= first).sort((a, b) => a - b);
    // 개념 강 전부 + 바로 뒤 문제편까지 한 번에. 소단원을 직접 나눴으면 그 끝 강 기준
    if (!ends.length && !c.probLectures?.length) return s.sciPerDay;
    const total = c.totalLectures ?? first;
    let end = ends[0] ?? first;
    if (!ends.length) while (end < total && !isProb(c, end)) end++;
    while (end < total && isProb(c, end + 1) && !ends.slice(1).includes(end)) end++;
    return Math.min(8, end - first + 1);
  };

  const st = { courses, progress: state.progress, settings: s };
  for (const d of eachDay(opt.from, to)) {
    const type = dayType(d);
    /** 이 강들이 그날 교시에 쪼개지지 않고 들어가는지 */
    const fits = (v: Record<string, number[]>) => !dayBlocks(d, s, undefined, opt.events, {
      mathMinutes: mathMinutesFor(st, v), korMinutes: originMinutes(st, v), sci: sciMinutesFor(st, v), must: mustKeys(st, v),
      noWorkbook: !Object.keys(v).some((id) => byId.get(id)?.track === 'mathwb'),
    }).some((b) => b.key.split('~')[0] === 'vocab' && b.split);
    // 일정 때문에 그 트랙 블록이 통째로 빠진 날은 그 트랙을 건너뜀
    let alive: Set<string> | null = null;
    const fix = opt.baselineMode ? undefined : opt.dayFix?.[d];
    if (fix || (!opt.baselineMode && (busyRanges(opt.events, d).length || homeworkPlan(d, opt.events)))) {
      const bs = fix ?? dayBlocks(d, s, undefined, opt.events);
      alive = new Set(bs.map((b) => b.kind === 'catchup' ? 'catchup' : b.track ?? '').filter(Boolean));
    }
    for (const track of TRACKS) {
      // 독서실: 그날 수학 분량이 정해진 뒤에 남는 자리를 다시 본다
      if (alive && !fix && (track === 'mathwb' || track === 'sci') && isHallDay(d, s)) {
        const mathMinutes = mathMinutesFor({ courses, progress: state.progress, settings: s }, days[d] ?? {});
        alive = new Set(dayBlocks(d, s, undefined, opt.events, { mathMinutes, must: track === 'mathwb' ? ['math1'] : ['math1', 'sci', ...(Object.keys(days[d] ?? {}).some((id) => byId.get(id)?.track === 'mathwb') ? ['mathwb'] : [])] }).map((b) => b.track ?? '').filter(Boolean));
      }
      if (alive && !alive.has(track)) continue;
      if (track === 'math' || track === 'mathwb' || track === 'sci') {
        const cap = fixedCap(track, type, s, !!opt.baselineMode, d);
        if (cap <= 0) continue;
        if (track === 'mathwb') {
          // 워크북(본강 끝난 다음 날부터) 먼저, 없으면 실모(요일·하루 1회)
          const got = take('mathwb', d, cap, (c) => !c.perDay && gateOk(c, d));
          if (!got) take('mathwb', d, 1, (c) => !!c.perDay && gateOk(c, d));
        } else if (track === 'math' && isFullDay(type)) {
          for (let k = 0; k < cap / 2; k++) if (!takeChunk('math', d, mathSize)) break;
        } else if (track === 'sci' && isFullDay(type)) {
          const it = queues.sci.find((x) => available(byId.get(x.courseId)!, x.n, d)), c = it && byId.get(it.courseId)!;
          if (it && c?.probLectures?.length && !opt.baselineMode && !fix && isHallDay(d, s)) {
            const v = days[d] ?? {}, unit = Array.from({ length: unitSize(c, it.n) }, (_, k) => it.n + k);
            if (!fits({ ...v, [c.id]: unit })) {
              // 소단원 하나가 안 들어가는 날은 과학을 쉬고 그 시간에 국어
              if (alive) alive = new Set(dayBlocks(d, s, undefined, opt.events, { mathMinutes: mathMinutesFor(st, v), must: ['math1', 'kor'] }).map((b) => b.track ?? '').filter(Boolean));
              continue;
            }
          }
          takeChunk('sci', d, unitSize);
        } else take(track, d, cap, () => true);
        continue;
      }
      if (track.startsWith('kor') && !(opt.baselineMode && d < PERIOD.vacationStart) && type !== 'febschool' && takeShared(track, d)) continue;
      // 유대종을 다 들은 뒤에는 그 국어 시간도 김승리로
      if (!spreadEligible(track, d) && !(track === 'kor-ksr' && !queues['kor-ydj'].length && spreadEligible('kor-ydj', d))) continue;
      if (opt.baselineMode && d < PERIOD.vacationStart) continue;
      const spreadLeft = queues[track].filter((i) => byId.get(i.courseId)!.mode === 'spread').length;
      let got = 0;
      if (spreadLeft > 0) {
        const cap = d <= target ? Math.ceil(spreadLeft / Math.max(1, eligibleLeft(track, d))) : 1;
        // 하루 상한은 그날 첫 강좌 기준(강의 시간이 블록을 크게 넘지 않게)
        const lead = queues[track].map((x) => byId.get(x.courseId)!).find((c) => c.mode === 'spread' && gateOk(c, d) && (!c.openDate || c.openDate <= d));
        got = take(track, d, Math.min(cap, lead?.perDay ?? cap), (c) => c.mode === 'spread' && gateOk(c, d));
      }
      if (got === 0) take(track, d, 1, (c) => c.mode !== 'spread' && !c.bothUntil);
    }
    // 독서실에서 시간이 모자란 날: 소단원을 쪼개지 않고, 여유 있는 과목을 통째로 다음 날로 넘긴다
    if (!opt.baselineMode && !fix && isHallDay(d, s) && isFullDay(type) && days[d]) {
      const on = (id: string, out: string[]) => out.some((t) => byId.get(id)?.track?.split('-')[0] === t);
      for (const out of [[], ['soc'], ['mathwb'], ['soc', 'mathwb'], ['kor'], ['soc', 'kor'], ['sci'], ['soc', 'sci'], ['soc', 'kor', 'mathwb'], ['kor', 'sci'], ['soc', 'kor', 'mathwb', 'sci']]) {
        const v = Object.fromEntries(Object.entries(days[d]).filter(([id]) => !on(id, out)));
        if (out.length < 4 && !fits(v)) continue;
        for (const id of Object.keys(days[d]).filter((x) => on(x, out)).reverse()) {
          const ns = days[d][id];
          queues[byId.get(id)!.track!].unshift(...ns.map((n) => ({ courseId: id, n })));
          assignedCount.set(id, (assignedCount.get(id) ?? 0) - ns.length);
        }
        days[d] = v;
        break;
      }
    }
    // 일요일 보충: 기준선보다 뒤처진 강좌만, 우선순위 순으로
    if (type === 'sun' && (!alive || alive.has('catchup')) && counter && !opt.baselineMode && d <= PERIOD.springEnd && s.sundayCatchup > 0) {
      for (let k = 0; k < s.sundayCatchup; k++) {
        let best: { track: TrackId; it: Item; p: number } | null = null;
        for (const track of TRACKS) {
          if (track === 'mathwb') continue; // 워크북·실모는 순서가 있어서 보충에 끼우지 않음
          const it = queues[track].find((x) => available(byId.get(x.courseId)!, x.n, d) && gateOk(byId.get(x.courseId)!, d));
          if (!it) continue;
          const c = byId.get(it.courseId)!;
          const base = counter(c.id, d);
          if (base == null) continue;
          const projected = doneSet(state, c.id).size + (assignedCount.get(c.id) ?? 0);
          if (projected >= base) continue;
          if (track === 'sci' && c.probLectures?.length && (k > 0 || unitSize(c, it.n) > 3)) continue;
          // 일요일 보충은 2시간: 킥오프는 소단원 하나가 들어갈 때만, 그것 하나만
          if (c.setMinutes && (k > 0 || mathSize(c, it.n) > 2)) continue;
          const p = priorityOf(c, it.n, s);
          if (!best || p < best.p) best = { track, it, p };
        }
        if (!best) break;
        const q = queues[best.track], i = q.indexOf(best.it), c = byId.get(best.it.courseId)!;
        const unit = !!c.setMinutes || (best.track === 'sci' && !!c.probLectures?.length);
        const size = c.setMinutes ? mathSize(c, best.it.n) : unit ? unitSize(c, best.it.n) : 1;
        for (let g = 0; g < size && q[i]?.courseId === c.id; g++) put(d, q.splice(i, 1)[0]);
        if (unit) break;
      }
    }
  }

  const overflow: Record<string, number[]> = {};
  for (const track of TRACKS) for (const it of queues[track]) {
    // 기간이 정해진 항목(실모: IDEA 미적 동안만)은 남아도 '밀림'이 아님
    if (byId.get(it.courseId)?.until) continue;
    (overflow[it.courseId] ??= []).push(it.n);
  }

  // 학평 범위가 3/24 뒤로 밀리면 → 학평 범위 먼저 배치하는 모드로 다시
  if (!criticalFirst && !opt.baselineMode) {
    const lateCritical = Object.entries(overflow).some(([cid, ns]) => ns.some((n) => isCritical(byId.get(cid)!, n, s)));
    if (lateCritical) return generatePlan(courses, state, s, { ...opt, criticalFirst: true });
  }
  return { days, overflow, criticalFirst };
}

/** 기존 계획에서 from 이전(지난 날)은 기록으로 남기고, from부터 새로 채운다 */
export function rebuildPlan(state: AppState, from: ISODate, today: ISODate = from): Plan {
  const keep: PlanDays = {};
  const exclude = new Set<string>();
  for (const [d, v] of Object.entries(state.plan?.days ?? {})) {
    if (d >= from) continue;
    keep[d] = v;
    // '내일부터' 재배치일 때 오늘 잡힌 강은 오늘에 그대로 둔다(중복 방지)
    if (d >= today) for (const [cid, ns] of Object.entries(v)) for (const n of ns) exclude.add(`${cid}#${n}`);
  }
  const res = generatePlan(state.courses, state, state.settings, { from, baseline: state.baseline, baselineInitial: state.baselineInitial, exclude, events: state.events, dayFix: state.dayFix });
  return {
    generatedAt: new Date().toISOString(),
    from,
    days: { ...keep, ...res.days },
    overflow: res.overflow,
    criticalFirst: res.criticalFirst,
  };
}

export function buildBaseline(courses: Course[], state: Pick<AppState, 'progress'>, s: Settings, from: ISODate = PERIOD.vacationStart): PlanDays {
  return generatePlan(courses, state, s, { from, baselineMode: true }).days;
}

/** 지난 날짜에 배치됐는데 아직 안 들은 강 */
export function overdueItems(state: AppState, today: ISODate): { courseId: string; n: number; date: ISODate }[] {
  const out: { courseId: string; n: number; date: ISODate }[] = [];
  // 오늘 이후로 이미 다시 배치된 강은 '밀림'으로 치지 않음
  const ahead = new Set<string>();
  for (const [d, v] of Object.entries(state.plan.days)) {
    if (d < today) continue;
    for (const [cid, ns] of Object.entries(v)) for (const n of ns) ahead.add(`${cid}#${n}`);
  }
  for (const [d, v] of Object.entries(state.plan.days)) {
    if (d >= today) continue;
    for (const [cid, ns] of Object.entries(v)) {
      const done = doneSet(state, cid);
      for (const n of ns) if (!done.has(n) && !ahead.has(`${cid}#${n}`)) out.push({ courseId: cid, n, date: d });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** 강좌별 계획상 마지막 날(예상 완강일). 넘친 강이 있으면 null */
export function expectedFinish(state: AppState, cid: string): ISODate | 'done' | 'overflow' | null {
  const c = state.courses.find((x) => x.id === cid);
  if (!c?.totalLectures) return null;
  const done = doneSet(state, cid);
  if (done.size >= c.totalLectures) return 'done';
  if (state.plan.overflow[cid]?.length) return 'overflow';
  let last: ISODate | null = null;
  for (const [d, v] of Object.entries(state.plan.days)) {
    const ns = v[cid];
    if (!ns) continue;
    if (ns.some((n) => !done.has(n)) && (!last || d > last)) last = d;
  }
  return last;
}

export function nextStudyDay(d: ISODate): ISODate {
  return addDays(d, 1);
}
