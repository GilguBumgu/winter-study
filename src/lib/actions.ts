// 상태를 바꾸는 공통 동작(draft를 직접 수정)
import { toISO, type ISODate } from './date';
import type { AppState, SubjectId } from '../types';

export function toggleLecture(d: AppState, cid: string, n: number, date: ISODate) {
  const p = (d.progress[cid] ??= { done: {} });
  if (p.done[n]) delete p.done[n];
  else p.done[n] = date;
}

export function setLectures(d: AppState, cid: string, ns: number[], on: boolean, date: ISODate) {
  const p = (d.progress[cid] ??= { done: {} });
  for (const n of ns) {
    if (on) p.done[n] ??= date;
    else delete p.done[n];
  }
}

export function setBlockDone(d: AppState, date: ISODate, key: string, on: boolean) {
  (d.blockDone[date] ??= {})[key] = on;
}

// ───── 타이머 ─────
export function timerElapsedMs(d: Pick<AppState, 'timer'>, now = Date.now()): number {
  const t = d.timer;
  if (!t) return 0;
  return t.accumulatedMs + (t.runningSince ? now - t.runningSince : 0);
}

export function stopTimer(d: AppState, now = Date.now()) {
  const t = d.timer;
  if (!t) return 0;
  const minutes = Math.round(timerElapsedMs(d, now) / 60000);
  if (minutes >= 1) {
    d.sessions.push({ id: `s${now}`, subject: t.subject, date: toISO(new Date(t.firstStart)), start: t.firstStart, minutes });
  }
  d.timer = null;
  return minutes;
}

export function startTimer(d: AppState, subject: SubjectId, now = Date.now()) {
  if (d.timer) {
    if (d.timer.subject === subject) {
      if (!d.timer.runningSince) d.timer.runningSince = now;
      return;
    }
    stopTimer(d, now);
  }
  d.timer = { subject, runningSince: now, accumulatedMs: 0, firstStart: now };
}

export function pauseTimer(d: AppState, now = Date.now()) {
  const t = d.timer;
  if (!t || !t.runningSince) return;
  t.accumulatedMs += now - t.runningSince;
  t.runningSince = null;
}

export function resumeTimer(d: AppState, now = Date.now()) {
  if (d.timer && !d.timer.runningSince) d.timer.runningSince = now;
}

export function fmtClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}
