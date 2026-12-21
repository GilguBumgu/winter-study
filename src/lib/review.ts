import type { AppState, DayReview, SubjectId } from '../types';
import { SUBJECTS } from '../types';
import { addDays, type ISODate } from './date';
import { buildDay } from './day';
import { doneSet, expectedFinish, rebuildPlan } from './planner';
import { liveSegment, msOn, sessionMsOn } from './studyday';
import type { Plan } from '../types';

export const SELF_LABEL = ['', '많이 아쉬움', '아쉬움', '보통', '잘함', '아주 잘함'];

/** 자동 평가: 계획 강 달성 60% + 목표 시간 40% (계획 강이 없으면 시간만) */
export function scoreOf(done: number, planned: number, minutes: number, targetMin: number): number {
  const t = targetMin ? Math.min(1, minutes / targetMin) : 0;
  const l = planned ? Math.min(1, done / planned) : null;
  return Math.round((l == null ? t : l * 0.6 + t * 0.4) * 100);
}

export function verdict(score: number): { word: string; line: string } {
  if (score >= 90) return { word: '아주 좋음', line: '계획을 거의 다 지켰어요. 이 흐름 그대로 내일도.' };
  if (score >= 75) return { word: '좋음', line: '대부분 해냈어요. 남은 건 내일 앞부분에 붙여 뒀어요.' };
  if (score >= 55) return { word: '보통', line: '절반 넘게 했어요. 내일은 첫 블록을 제시간에 시작하는 것부터.' };
  if (score >= 30) return { word: '아쉬움', line: '밀린 강은 뒤로 옮겼어요. 내일은 수학 세트 하나만큼은 꼭 끝내기.' };
  return { word: '많이 아쉬움', line: '쉬어 가는 날도 있어요. 내일 시간표 첫 칸만 지키면 다시 붙어요.' };
}

const finishText = (f: ReturnType<typeof expectedFinish>) => (f === 'done' ? '완강' : f === 'overflow' ? '3/24 이후' : f ?? '–');

/** 오늘 정리 + 내일부터 다시 짠 계획(아직 저장 안 함) */
export function draftReview(state: AppState, today: ISODate, now = Date.now()): { review: DayReview; plan: Plan } {
  const minutes = Math.round(msOn(state.sessions, today, state.timer, now) / 60000);
  const bySubject: Partial<Record<SubjectId, number>> = {};
  const live = liveSegment(state.timer, now);
  for (const s of [...state.sessions, ...(live ? [live] : [])]) {
    const m = sessionMsOn(s, today) / 60000;
    if (m > 0) bySubject[s.subject] = (bySubject[s.subject] ?? 0) + m;
  }
  for (const k of Object.keys(bySubject) as SubjectId[]) bySubject[k] = Math.round(bySubject[k]!);

  const todayPlan = state.plan.days[today] ?? {};
  let planned = 0, done = 0;
  const undone: { courseId: string; n: number }[] = [];
  for (const [cid, ns] of Object.entries(todayPlan)) {
    const ds = doneSet(state, cid);
    for (const n of ns) { planned++; if (ds.has(n)) done++; else undone.push({ courseId: cid, n }); }
  }
  let ahead = 0;
  for (const [cid, p] of Object.entries(state.progress)) {
    const plannedNs = new Set(todayPlan[cid] ?? []);
    for (const [n, d] of Object.entries(p.done)) if (d === today && !plannedNs.has(Number(n))) ahead++;
  }

  const blocks = buildDay(state, today).filter((b) => b.kind !== 'meal' && b.kind !== 'event');
  const blocksDone = blocks.filter((b) => (b.lectures.length
    ? b.lectures.every((it) => doneSet(state, it.courseId).has(it.n))
    : state.blockDone[today]?.[b.key])).length;

  // 못 들은 강은 내일부터 다시 배치(오늘 기록은 그대로)
  const tomorrow = addDays(today, 1);
  const plan = rebuildPlan(state, tomorrow, tomorrow);
  const after = { ...state, plan };
  const firstDay = (cid: string, n: number): ISODate | null => {
    let best: ISODate | null = null;
    for (const [d, v] of Object.entries(plan.days)) if (d >= tomorrow && v[cid]?.includes(n) && (!best || d < best)) best = d;
    return best;
  };
  const moved = undone.map((u) => ({ ...u, to: firstDay(u.courseId, u.n) }));
  const finish: DayReview['finish'] = [];
  for (const c of state.courses) {
    if (!c.track || c.hidden || c.skip || !c.totalLectures) continue;
    const b = finishText(expectedFinish(state, c.id));
    const a = finishText(expectedFinish(after, c.id));
    if (a !== b) finish.push({ courseId: c.id, before: b, after: a });
  }
  const target = state.settings.dailyTargetHours * 60;
  const prev = state.reviews?.[today];
  return {
    review: {
      at: new Date(now).toISOString(), minutes, target, bySubject, planned, done, ahead,
      blocksDone, blocksTotal: blocks.length, moved, finish,
      score: scoreOf(done, planned, minutes, target),
      self: prev?.self, good: prev?.good, bad: prev?.bad, tomorrow: prev?.tomorrow,
    },
    plan,
  };
}

export const subjectOrder = SUBJECTS.map((s) => s.id);
