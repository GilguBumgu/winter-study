// 진도율·계획 대비 실제·주간 달성률·연속 달성일·학평 준비율
import { msOn, sessionMsOn } from './studyday';
import { addDays, mondayOf, type ISODate } from './date';
import { baselineCounter, doneSet, expectedFinish, isCritical, isPlannable } from './planner';
import type { AppState, Course, SubjectId } from '../types';

export interface CourseStat {
  course: Course;
  done: number;
  total: number | null;
  pct: number | null;
  /** 기준 계획상 어제까지 누적 목표 */
  expected: number | null;
  /** + 앞섬 / - 뒤처짐 */
  diff: number | null;
  finish: ReturnType<typeof expectedFinish>;
}

export function courseStat(state: AppState, c: Course, today: ISODate, counter = baselineCounter(state.baseline, state.baselineInitial)): CourseStat {
  const done = doneSet(state, c.id).size;
  const total = c.totalLectures;
  const expectedRaw = counter(c.id, addDays(today, -1));
  const expected = expectedRaw == null ? null : Math.min(expectedRaw, total ?? expectedRaw);
  return {
    course: c,
    done,
    total,
    pct: total ? Math.min(1, done / total) : null,
    expected,
    diff: expected == null ? null : done - expected,
    finish: expectedFinish(state, c.id),
  };
}

export function visibleCourses(state: AppState): Course[] {
  return state.courses.filter((c) => !c.hidden);
}

export function subjectProgress(state: AppState, subject: SubjectId): { done: number; total: number } | null {
  let done = 0;
  let total = 0;
  for (const c of state.courses) {
    if (c.subject !== subject || !isPlannable(c)) continue;
    total += c.totalLectures!;
    done += Math.min(doneSet(state, c.id).size, c.totalLectures!);
  }
  return total ? { done, total } : null;
}

/** 3/24 학평 범위 준비율: 수학 범위 강 + (강 수가 정해졌다면) 통사 개념 강 */
export function examReadiness(state: AppState) {
  const parts: { label: string; done: number; total: number }[] = [];
  let mDone = 0;
  let mTotal = 0;
  for (const c of state.courses) {
    if (c.subject !== 'math' || !isPlannable(c)) continue;
    const ds = doneSet(state, c.id);
    for (let n = 1; n <= c.totalLectures!; n++) {
      if (!isCritical(c, n, state.settings)) continue;
      mTotal++;
      if (ds.has(n)) mDone++;
    }
  }
  parts.push({ label: '수학 (대수·미적Ⅰ·순열과 조합)', done: mDone, total: mTotal });
  const soc = state.courses.find((c) => c.id === 'ajg-real-concept');
  if (soc && isPlannable(soc)) {
    parts.push({ label: '통합사회 진짜 개념이다', done: Math.min(doneSet(state, soc.id).size, soc.totalLectures!), total: soc.totalLectures! });
  }
  const done = parts.reduce((s, p) => s + p.done, 0);
  const total = parts.reduce((s, p) => s + p.total, 0);
  return { pct: total ? done / total : 0, done, total, parts };
}

/** 이번 주(월~일) 계획된 강 중 완료한 비율 */
export function weeklyRate(state: AppState, today: ISODate) {
  const mon = mondayOf(today);
  const sun = addDays(mon, 6);
  let planned = 0;
  let done = 0;
  for (const [d, v] of Object.entries(state.plan.days)) {
    if (d < mon || d > sun) continue;
    for (const [cid, ns] of Object.entries(v)) {
      const ds = doneSet(state, cid);
      planned += ns.length;
      done += ns.filter((n) => ds.has(n)).length;
    }
  }
  return { planned, done, rate: planned ? done / planned : null, mon, sun };
}

/** 하루 계획 강을 그날 안에 다 들었는지 */
export function dayAchieved(state: AppState, d: ISODate): boolean | null {
  const v = state.plan.days[d];
  if (!v) return null;
  let any = false;
  for (const [cid, ns] of Object.entries(v)) {
    const done = state.progress[cid]?.done ?? {};
    const skip = state.progress[cid]?.skip ?? {};
    for (const n of ns) {
      any = true;
      if (skip[n]) continue;
      if (!done[n] || done[n] > d) return false;
    }
  }
  return any ? true : null;
}

/** 연속 달성일(계획이 없는 날은 건너뜀). 오늘은 달성했을 때만 셈 */
export function streak(state: AppState, today: ISODate): number {
  let count = 0;
  if (dayAchieved(state, today) === true) count++;
  for (let d = addDays(today, -1), guard = 0; guard < 120; d = addDays(d, -1), guard++) {
    if (d < '2026-12-21') break;
    const a = dayAchieved(state, d);
    if (a === null) continue;
    if (!a) break;
    count++;
  }
  return count;
}

export function minutesBySubject(state: AppState, from: ISODate, to: ISODate): Record<SubjectId, number> {
  const out: Record<SubjectId, number> = { kor: 0, math: 0, eng: 0, sci: 0, soc: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) for (const s of state.sessions) out[s.subject] += sessionMsOn(s, d) / 60000;
  for (const k of Object.keys(out) as SubjectId[]) out[k] = Math.round(out[k]);
  return out;
}

/** 공부일 d의 기록 시간(분, 새벽 5시 기준으로 나눔) */
export function minutesOn(state: AppState, d: ISODate): number {
  return Math.round(msOn(state.sessions, d) / 60000);
}

/** 강좌 상태: 같은 트랙에서 앞 강좌를 다 끝내면 다음 강좌가 '진행중' */
export function courseStatus(state: AppState, c: Course): '완강' | '진행중' | '예정' {
  const total = c.totalLectures ?? 0;
  const done = doneSet(state, c.id).size;
  if (total && done >= total) return '완강';
  if (done > 0) return '진행중';
  if (!c.track) return '예정';
  const same = state.courses.filter((x) => x.track === c.track && isPlannable(x) && !x.optional).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const first = same.find((x) => doneSet(state, x.id).size < (x.totalLectures ?? 0));
  return first?.id === c.id ? '진행중' : '예정';
}
