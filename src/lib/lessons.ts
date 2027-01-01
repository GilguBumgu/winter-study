// 영어 숙제 앱 시간표의 보강·결강·휴무 → 내 일정(CalEvent)으로 바꿔 시간표에 반영
import { addDays, diffDays, fmtMDW, hmToMin, minToHM, weekday, type ISODate } from './date';
import { hasRegular, regularStart } from './schedule';
import { rebuildPlan } from './planner';
import type { Portal } from './academy';
import type { AppState, CalEvent } from '../types';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const isDate = (x: unknown): x is ISODate => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const hm = (x: unknown): number | null => (/^\d{1,2}:\d{2}/.test(String(x ?? '')) ? hmToMin(String(x).slice(0, 5)) : null);

/** 오늘부터 90일 안의 보강·결강. 이미 시간표에 있는 정규 수업과 같은 시각이면 뺀다 */
export function lessonEvents(data: Portal | null, today: ISODate): CalEvent[] | null {
  if (!data || !Array.isArray(data.extras)) return null; // 시간표를 안 주는 응답이면 있던 것을 건드리지 않는다
  const out = new Map<string, CalEvent>();
  const put = (e: CalEvent) => out.set(e.id, e);
  const near = (d: ISODate) => d >= today && diffDays(today, d) <= 90;
  for (const x of data.extras) {
    if (!x || !isDate(x.d) || !near(x.d)) continue;
    const base = { date: x.d, calendar: '영어', source: 'academy' as const };
    if (x.k === 'cancel') {
      if (hasRegular(x.d)) put({ ...base, id: `les-${x.d}-off`, title: '영어 코칭 결강', busy: false, lesson: 'cancel' });
      continue;
    }
    if (x.k !== 'extra' && x.k !== 'normal') continue;
    let start = hm(x.at), end = start == null ? null : start + (Number(x.dur) || 60);
    if (start == null) {
      // 시각 대신 교시 번호로 오면 학원 시간표 틀에서 찾는다
      const m = String(data.frame?.[x.day ?? DAYS[weekday(x.d)]]?.[Number(x.slot)]?.time ?? '').match(/(\d{1,2}:\d{2})\s*[-~–]\s*(\d{1,2}:\d{2})/);
      if (m) { start = hmToMin(m[1]); end = hmToMin(m[2]); }
    }
    const note = x.title ? { note: String(x.title).slice(0, 80) } : {};
    if (start == null || end == null || end <= start) { put({ ...base, ...note, id: `les-${x.d}-q`, title: '영어 보강 · 시각 미정', busy: false, lesson: 'extra' }); continue; }
    if (regularStart(x.d) === start) continue;
    put({ ...base, ...note, id: `les-${x.d}-${start}`, title: '영어 보강', start: minToHM(start), end: minToHM(Math.min(end, 1439)), busy: true, lesson: 'extra' });
  }
  for (const e of data.events ?? []) {
    if (e?.kind !== 'closed' || !isDate(e.start)) continue;
    const to = isDate(e.end) ? e.end : e.start;
    for (let d = e.start < today ? today : e.start; d <= to && near(d); d = addDays(d, 1)) {
      if (hasRegular(d)) put({ id: `les-${d}-off`, date: d, title: '영어 코칭 휴무', calendar: '영어', busy: false, lesson: 'cancel', source: 'academy' });
    }
  }
  return [...out.values()].sort((a, b) => `${a.date}${a.start ?? ''}`.localeCompare(`${b.date}${b.start ?? ''}`));
}

const sig = (e: CalEvent) => [e.id, e.start, e.end, e.title, e.note ?? ''].join('|');
export const lessonText = (e: CalEvent) => `${fmtMDW(e.date)}${e.start ? ` ${e.start}` : ''} ${e.title.replace(/^영어 /, '').replace(' · 시각 미정', '(시각 미정)')}`;

/** draft를 고친다. 바뀐 것이 있으면 알림 문구, 없으면 null */
export function applyLessons(d: AppState, data: Portal | null, at: number, today: ISODate): string | null {
  if (at <= (d.lessonsAt ?? 0)) return null; // 다른 기기가 더 새로운 시간표를 이미 반영함
  const next = lessonEvents(data, today);
  if (!next) return null;
  const mine = d.events.filter((e) => e.lesson && e.date >= today);
  const was = new Set(mine.map(sig)), now = new Set(next.map(sig));
  const added = next.filter((e) => !was.has(sig(e))), gone = mine.filter((e) => !now.has(sig(e)));
  if (!added.length && !gone.length) return null;
  d.events = [...d.events.filter((e) => !(e.lesson && e.date >= today)), ...next];
  d.lessonsAt = at;
  // 바뀐 날의 전날(숙제 칸)부터 다시 배치. 오늘 것이 바뀐 게 아니면 오늘은 그대로 둔다
  const first = [...added, ...gone].map((e) => e.date).sort()[0], tmr = addDays(today, 1);
  const from = first === today ? today : addDays(first, -1) < tmr ? tmr : addDays(first, -1);
  d.plan = rebuildPlan(d, from, today);
  const list = added.length ? added : gone;
  return `${added.length ? '영어 시간표 반영' : '영어 시간표에서 빠짐'} · ${list.slice(0, 2).map(lessonText).join(', ')}${list.length > 2 ? ` 외 ${list.length - 2}개` : ''}`;
}
