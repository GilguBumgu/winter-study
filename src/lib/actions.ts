// 상태를 바꾸는 공통 동작(draft를 직접 수정)
import { type ISODate } from './date';
import { studyDay } from './studyday';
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
// 돌아가는 동안엔 '구간 시작 시각'만 들고 있고, 멈출 때 [시작, 끝]을 세션으로 저장한다.
export function timerElapsedMs(d: Pick<AppState, 'timer'>, now = Date.now()): number {
  const t = d.timer;
  if (!t) return 0;
  return t.accumulatedMs + (t.runningSince ? Math.max(0, now - t.runningSince) : 0);
}

/** 화면 숫자가 넘어가는 기준 시각 */
export const timerAnchor = (d: Pick<AppState, 'timer'>) => (d.timer?.runningSince ? d.timer.runningSince - d.timer.accumulatedMs : 0);

/** 지금 구간을 at 시각에 닫고 세션으로 저장 */
function closeSegment(d: AppState, at: number) {
  const t = d.timer;
  if (!t?.runningSince) return;
  const end = Math.max(t.runningSince, at);
  if (end - t.runningSince >= 1000) {
    // 다른 기기에서 이미 닫은 같은 구간이면 바꿔 넣는다(두 번 세지 않게)
    d.sessions = d.sessions.filter((s) => s.id !== `s${t.runningSince}`);
    d.sessions.push({
      id: `s${t.runningSince}`, subject: t.subject, date: studyDay(t.runningSince),
      start: t.runningSince, end, minutes: Math.round((end - t.runningSince) / 60000),
      ...(t.courseId ? { courseId: t.courseId } : {}), ...(t.lecture ? { lecture: t.lecture } : {}), ...(t.memo ? { memo: t.memo } : {}),
    });
  }
  t.accumulatedMs += end - t.runningSince;
  t.runningSince = null;
}

export function pauseTimer(d: AppState, now = Date.now()) {
  closeSegment(d, now);
}

/** 멈춘 뒤 다시 시작(15초 안이면 최대 집중 시간이 이어진다 — 계산은 studyday.ts) */
export function resumeTimer(d: AppState, now = Date.now()) {
  const t = d.timer;
  if (t && !t.runningSince) { t.runningSince = now; t.hiddenAt = null; t.lastSeen = now; t.autoPaused = undefined; }
}

/** 종료: 이 타이머의 총 시간(분)을 돌려준다 */
export function stopTimer(d: AppState, now = Date.now()): number {
  const t = d.timer;
  if (!t) return 0;
  closeSegment(d, now);
  const minutes = Math.round(t.accumulatedMs / 60000);
  d.timer = null;
  return minutes;
}

export interface StartOpts { courseId?: string; lecture?: number; memo?: string; device?: string; words?: boolean }

/** 과목을 누르면 바로 시작. 다른 과목이 돌고 있으면 그건 닫고 새로(동시에 1개만) */
export function startTimer(d: AppState, subject: SubjectId, now = Date.now(), opts: StartOpts = {}) {
  if (d.timer) {
    if (d.timer.subject === subject && !opts.courseId && !opts.lecture) {
      resumeTimer(d, now);
      return;
    }
    stopTimer(d, now);
  }
  d.timer = { subject, runningSince: now, accumulatedMs: 0, firstStart: now, lastSeen: now, ...opts };
}

/** 화면을 벗어났다가 돌아왔을 때: 기준 초를 넘겼으면 떠난 시각에서 멈춤(떠나 있던 시간은 빠짐) */
/** 사전을 보러 나가 있어도 공부로 쳐 주는 최대 시간(한 번 나갈 때마다) */
export const DICT_MAX_MIN = 30;

/** 영어 타이머 중 '사전 사용하기': 이번에 화면을 떠나는 건 자동 정지하지 않는다 */
export function markDict(d: AppState, now: number) {
  if (d.timer?.runningSince && d.timer.subject === 'eng') d.timer.dictSince = now;
}

export function applyAway(d: AppState, now: number, limitSec: number): number {
  const t = d.timer;
  if (!t?.runningSince || !t.hiddenAt) { if (t) { t.hiddenAt = null; delete t.dictSince; } return 0; }
  const away = now - t.hiddenAt;
  if (t.dictSince) {
    delete t.dictSince;
    const max = DICT_MAX_MIN * 60_000;
    if (away > max) {
      // 사전 시간은 인정하되, 그 뒤로 오래 안 돌아왔으면 거기서 멈춘다
      const at = t.hiddenAt + max;
      closeSegment(d, at);
      t.autoPaused = { at, awayMs: away - max };
      t.hiddenAt = null;
      return away - max;
    }
    t.hiddenAt = null;
    t.lastSeen = now;
    return 0;
  }
  if (limitSec > 0 && !t.courseId && !t.words && away > limitSec * 1000) {
    const at = t.hiddenAt;
    closeSegment(d, at);
    t.autoPaused = { at, awayMs: away };
    t.hiddenAt = null;
    return away;
  }
  t.hiddenAt = null;
  t.lastSeen = now;
  return 0;
}

/** '잠드셨나요?'에서 '네': 마지막으로 화면을 본 시각에서 끝냄 */
export function endAtLastSeen(d: AppState) {
  const t = d.timer;
  if (!t) return 0;
  const at = t.lastSeen ?? t.runningSince ?? Date.now();
  closeSegment(d, at);
  return stopTimer(d, at);
}

export function fmtClock(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}
