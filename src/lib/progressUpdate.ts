// 9장: 진도 JSON 붙여넣기 업데이트 (Claude 채팅에서 받은 형식)
import type { AppState } from '../types';
import type { ISODate } from './date';
import { todayISO } from './date';

export interface ProgressUpdate {
  checkedAt?: string;
  source?: string;
  courses?: { id: string; doneLectures?: number | null; sitePercent?: number | null; endDate?: string | null }[];
  releases?: { id: string; released?: boolean; totalLectures?: number | null }[];
}

export interface Change {
  id: string;
  name: string;
  field: string;
  before: string;
  after: string;
}

export function isProgressUpdate(x: unknown): x is ProgressUpdate {
  const o = x as ProgressUpdate;
  return !!o && typeof o === 'object' && (Array.isArray(o.courses) || Array.isArray(o.releases)) && !('state' in (o as object));
}

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v));

export function diffUpdate(state: AppState, u: ProgressUpdate): { changes: Change[]; unknown: string[] } {
  const changes: Change[] = [];
  const unknown: string[] = [];
  const byId = new Map(state.courses.map((c) => [c.id, c]));
  for (const row of u.courses ?? []) {
    const c = byId.get(row.id);
    if (!c) { unknown.push(row.id); continue; }
    const p = state.progress[c.id] ?? { done: {} };
    const curDone = Object.keys(p.done).length;
    if (row.doneLectures != null && row.doneLectures !== curDone)
      changes.push({ id: c.id, name: c.name, field: '완료 강', before: `${curDone}강`, after: `${row.doneLectures}강` });
    if (row.sitePercent !== undefined && row.sitePercent !== (p.sitePercent ?? null))
      changes.push({ id: c.id, name: c.name, field: '사이트 진도율', before: p.sitePercent == null ? '–' : `${p.sitePercent}%`, after: row.sitePercent == null ? '–' : `${row.sitePercent}%` });
    if (row.endDate !== undefined && (row.endDate ?? undefined) !== c.endDate)
      changes.push({ id: c.id, name: c.name, field: '수강 종료일', before: show(c.endDate), after: show(row.endDate) });
  }
  for (const r of u.releases ?? []) {
    const c = byId.get(r.id);
    if (!c) { unknown.push(r.id); continue; }
    if (r.released !== undefined && r.released !== c.released)
      changes.push({ id: c.id, name: c.name, field: '출시', before: c.released ? '출시' : '대기', after: r.released ? '출시' : '대기' });
    if (r.totalLectures !== undefined && r.totalLectures !== c.totalLectures)
      changes.push({ id: c.id, name: c.name, field: '총 강 수', before: show(c.totalLectures), after: show(r.totalLectures) });
  }
  return { changes, unknown };
}

/** 완료 강을 1..n 으로 맞춘다. 새로 체크되는 강의 완료일은 확인 날짜로 */
export function setDoneCount(state: AppState, id: string, n: number, date: ISODate) {
  const p = (state.progress[id] ??= { done: {} });
  const next: Record<number, ISODate> = {};
  for (let i = 1; i <= n; i++) next[i] = p.done[i] ?? date;
  p.done = next;
}

export function applyUpdate(draft: AppState, u: ProgressUpdate): void {
  const date = (u.checkedAt ?? '').slice(0, 10) || todayISO();
  const byId = new Map(draft.courses.map((c) => [c.id, c]));
  for (const r of u.releases ?? []) {
    const c = byId.get(r.id);
    if (!c) continue;
    if (r.released !== undefined) c.released = r.released;
    if (r.totalLectures !== undefined) c.totalLectures = r.totalLectures;
  }
  for (const row of u.courses ?? []) {
    const c = byId.get(row.id);
    if (!c) continue;
    const p = (draft.progress[c.id] ??= { done: {} });
    if (row.doneLectures != null) setDoneCount(draft, c.id, Math.max(0, Math.min(row.doneLectures, c.totalLectures ?? row.doneLectures)), date);
    if (row.sitePercent !== undefined) {
      p.sitePercent = row.sitePercent;
      p.siteCheckedAt = u.checkedAt ?? new Date().toISOString();
      p.siteSource = u.source;
    }
    if (row.endDate !== undefined) c.endDate = row.endDate ?? undefined;
  }
}

export const UPDATE_EXAMPLE = `{
  "checkedAt": "2026-12-21T11:50:00+09:00",
  "source": "megastudy",
  "courses": [
    { "id": "jnb-master", "doneLectures": 23, "sitePercent": 24, "endDate": "2026-12-31" }
  ],
  "releases": [
    { "id": "ksr-frame-dokjak", "released": false, "totalLectures": null }
  ]
}`;
