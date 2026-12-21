// 내 일정(캘린더) 계산
import { hmToMin, type ISODate } from './date';
import type { CalEvent } from '../types';

export function eventsOn(events: CalEvent[] | undefined, d: ISODate): CalEvent[] {
  return (events ?? []).filter((e) => e.date <= d && (e.endDate ?? e.date) >= d)
    .sort((a, b) => (a.start ?? '') < (b.start ?? '') ? -1 : 1);
}

/** 그날 공부를 못 하는 시간대(분). 종일 일정이면 0–1440 */
export function busyRanges(events: CalEvent[] | undefined, d: ISODate): { start: number; end: number; ev: CalEvent }[] {
  const out: { start: number; end: number; ev: CalEvent }[] = [];
  for (const e of eventsOn(events, d)) {
    if (e.busy === false) continue;
    if (!e.start) { out.push({ start: 0, end: 1440, ev: e }); continue; }
    const multi = e.endDate && e.endDate !== e.date;
    const s = d === e.date || !multi ? hmToMin(e.start) : 0;
    const en = e.end ? (d === (e.endDate ?? e.date) || !multi ? hmToMin(e.end) : 1440) : s + 60;
    out.push({ start: s, end: Math.max(en, s + 15), ev: e });
  }
  return out;
}

export const evTime = (e: CalEvent) => (e.start ? `${e.start}${e.end ? `–${e.end}` : ''}` : '종일');
