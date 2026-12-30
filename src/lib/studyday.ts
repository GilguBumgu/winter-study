// '공부하는 하루' 계산: 새벽 5시(설정값)를 하루 경계로 쓴다.
// 공부 시간은 시작·끝 시각만 저장하고, 보여줄 때마다 여기서 계산한다(1초씩 더해 저장하지 않음).
import { addDays, fromISO, toISO, type ISODate } from './date';
import type { Session, TimerState } from '../types';

export const DAY_START_HOUR = 5;

/** 그 시각이 속한 공부일(새벽 5시 전이면 전날) */
export function studyDay(ts: number, startHour = DAY_START_HOUR): ISODate {
  try {
    return toISO(new Date(ts - startHour * 3600_000));
  } catch {
    return toISO(new Date());
  }
}

/** 공부일 d의 시작 시각(로컬 d 05:00) */
export function dayStartMs(d: ISODate, startHour = DAY_START_HOUR): number {
  const x = fromISO(d);
  x.setHours(startHour, 0, 0, 0);
  return x.getTime();
}

export function sessionEnd(s: Session): number {
  return s.end ?? s.start + s.minutes * 60000;
}

/** 세션이 공부일 d에 들어간 시간(ms). 시작·끝이 있는 기록은 5시 기준으로 잘라서 나눈다 */
export function sessionMsOn(s: Session, d: ISODate, startHour = DAY_START_HOUR): number {
  if (s.end == null) return s.date === d ? s.minutes * 60000 : 0; // 직접 입력(시각 없음)
  const a = dayStartMs(d, startHour);
  const b = dayStartMs(addDays(d, 1), startHour);
  return Math.max(0, Math.min(s.end, b) - Math.max(s.start, a));
}

/** 지금 돌아가는 타이머 구간을 세션처럼 */
export function liveSegment(t: TimerState | null, now: number): Session | null {
  if (!t?.runningSince) return null;
  return { id: 'live', subject: t.subject, date: studyDay(t.runningSince), start: t.runningSince, end: now, minutes: 0 };
}

export function msOn(sessions: Session[], d: ISODate, timer: TimerState | null = null, now = Date.now()): number {
  const live = liveSegment(timer, now);
  // 다른 기기에서 닫힌 기록이 먼저 왔으면 같은 구간을 두 번 더하지 않는다
  const past = live ? sessions.filter((s) => s.id !== `s${live.start}`) : sessions;
  return [...past, ...(live ? [live] : [])].reduce((a, s) => a + sessionMsOn(s, d), 0);
}

/** 그날 최대 집중 시간: 15초 안에 다시 시작한 구간은 이어서 하나로 본다 */
export function maxFocusMs(sessions: Session[], d: ISODate, timer: TimerState | null = null, now = Date.now(), gapMs = 15_000): number {
  const a = dayStartMs(d), b = dayStartMs(addDays(d, 1));
  const live = liveSegment(timer, now);
  const segs = [...sessions, ...(live ? [live] : [])]
    .filter((s) => s.end != null && !s.manual)
    .map((s) => [Math.max(s.start, a), Math.min(s.end!, b)] as const)
    .filter(([x, y]) => y > x)
    .sort((p, q) => p[0] - q[0]);
  let best = 0, curStart = -1, curEnd = -1, cur = 0;
  for (const [x, y] of segs) {
    if (curEnd >= 0 && x - curEnd <= gapMs) { cur += y - x; curEnd = Math.max(curEnd, y); }
    else { cur = y - x; curStart = x; curEnd = y; }
    void curStart;
    best = Math.max(best, cur);
  }
  return best;
}

/** 지금 이어지는 집중 구간 길이(15초 규칙 포함) */
export function currentFocusMs(sessions: Session[], timer: TimerState | null, now = Date.now(), gapMs = 15_000): number {
  if (!timer?.runningSince) return 0;
  let len = now - timer.runningSince;
  let edge = timer.runningSince;
  const ended = sessions.filter((s) => s.end != null && !s.manual).sort((p, q) => q.end! - p.end!);
  for (const s of ended) {
    if (edge - s.end! > gapMs) break;
    if (s.end! > edge) continue;
    len += s.end! - s.start;
    edge = s.start;
  }
  return len;
}
