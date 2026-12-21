// 날짜는 전부 로컬(한국) 기준 'YYYY-MM-DD' 문자열로 다룬다.
export type ISODate = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(): ISODate {
  return toISO(new Date());
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function diffDays(a: ISODate, b: ISODate): number {
  // b - a (일)
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);
}

export function* eachDay(from: ISODate, to: ISODate): Generator<ISODate> {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

/** 0=일 … 6=토 */
export function weekday(s: ISODate): number {
  return fromISO(s).getDay();
}

export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function fmtMD(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function fmtMDW(s: ISODate): string {
  return `${fmtMD(s)}(${WEEKDAY_KO[weekday(s)]})`;
}

export function fmtLong(s: ISODate): string {
  const d = fromISO(s);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAY_KO[d.getDay()]}요일`;
}

/** 그 주 월요일 */
export function mondayOf(s: ISODate): ISODate {
  const w = weekday(s);
  return addDays(s, w === 0 ? -6 : 1 - w);
}

export function minToHM(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function hmToMin(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}
