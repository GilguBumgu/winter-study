// 워드마스터·수업 단어 계산
import type { ISODate } from './date';
import type { WordMaster } from '../types';

export type WmKind = 'mean' | 'spell';
export const WM_KIND_LABEL: Record<WmKind, string> = { mean: '뜻', spell: '철자' };

/**
 * 오늘 할 번호: 어제까지 못 끝낸 것 중 앞 번호부터 perDay개.
 * 오늘 끝낸 것도 오늘 목록에 남겨 두어(체크된 채로) 하루 분량이 밀려 들어오지 않게 한다.
 * 못 끝낸 번호는 다음 날 그대로 다시 나온다.
 */
export function wmToday(wm: WordMaster, kind: WmKind, today: ISODate): number[] {
  const out: number[] = [];
  const done = wm.done[kind] ?? {};
  for (let n = wm.from; n <= wm.to && out.length < Math.max(1, wm.perDay); n++) {
    const d = done[String(n)];
    if (!d || d >= today) out.push(n);
  }
  return out;
}

export function wmLeft(wm: WordMaster, kind: WmKind): number {
  let c = 0;
  for (let n = wm.from; n <= wm.to; n++) if (!wm.done[kind]?.[String(n)]) c++;
  return c;
}

/** 학원 단어 진도 글자에서 워드마스터 여부·뜻/철자·시작 번호 읽기 */
export function parseWordText(text: string): { wm: boolean; kind: WmKind | null; start: number } {
  const wm = /워드\s*마스터|word\s*master/i.test(text);
  const kind: WmKind | null = /철자|스펠/.test(text) ? 'spell' : /뜻|의미/.test(text) ? 'mean' : null;
  const m = text.replace(/[~～]/g, '-').match(/(\d+)(?:\s*-\s*\d+)?\s*$/);
  return { wm, kind, start: m ? Number(m[1]) : Number.MAX_SAFE_INTEGER };
}

/** 학원 과제가 '수업 단어'인지: 단어장 범위(wb)가 붙었거나 이름이 단어 과제 */
export function isLessonWord(a: { name: string; wb?: string }): boolean {
  return !!a.wb || /단어/.test(a.name);
}

/** 학원 워드마스터 진도 글자 → 책 이름과 번호 범위. "워드마스터 수능2000(뜻) 11-28" → { book: "워드마스터 수능2000", from: 11, to: 28 } */
export function parseWmRange(text: string): { book: string; from: number; to: number } | null {
  const t = text.replace(/[~～]/g, '-');
  const m = t.match(/(\d+)(?:\s*-\s*(\d+))?\s*$/);
  if (!m) return null;
  const from = Number(m[1]); const to = m[2] ? Number(m[2]) : from;
  const book = t.slice(0, m.index).replace(/\((뜻|철자|의미|스펠링?)\)/g, '').replace(/\s+/g, ' ').trim();
  return { book, from, to: Math.max(from, to) };
}

/** 오늘 칠 번호(하루 perDay개): 오늘 체크한 번호는 그대로 남기고, 그 전에 친 번호는 건너뛴다. 못 친 번호는 다음 날 다시. */
export function wmPick(checks: Record<string, string>, key: (n: number) => string, from: number, to: number, today: string, perDay = 1): number[] {
  const out: number[] = [];
  for (let n = from; n <= to && out.length < perDay; n++) {
    const d = checks[key(n)];
    if (!d || d >= today) out.push(n);
  }
  return out;
}

export const lessonKey = (a: { date: string; name: string }) => `L:${a.date}:${a.name}`;
export const wmKey = (kind: string, n: number) => `W:${kind}:${n}`;
