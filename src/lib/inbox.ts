// 바깥(캘린더 AI·Claude)에서 들어온 변경을 앱 상태에 반영한다.
// 같은 항목을 두 기기가 동시에 처리해도 결과가 같도록(id 기준으로 덮어쓰기) 만든다.
import { applyUpdate, diffUpdate, isProgressUpdate } from './progressUpdate';
import { rebuildPlan } from './planner';
import { addTodayEvent } from './sleep';
import type { ISODate } from './date';
import type { AppState, CalEvent, MarkFile, NewsItem } from '../types';

export type InboxType = 'calendar' | 'news' | 'todo' | 'progress';
export interface InboxItem { id: string; type: InboxType | string; payload: unknown; from?: string; at?: string }

export interface CalendarPayload {
  events?: Partial<CalEvent>[];
  /** 지울 일정 id */
  deleted?: string[];
  /** 이 기간(·캘린더)의 일정은 events로 통째로 바꾼다 */
  range?: { from: ISODate; to: ISODate; calendar?: string };
}

const isDate = (s: unknown): s is ISODate => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isHM = (s: unknown): s is string => typeof s === 'string' && /^\d{1,2}:\d{2}$/.test(s);
const hm = (s: string) => s.padStart(5, '0');

/** 들어온 글(JSON 문자열 또는 객체)을 항목으로 */
export function parseInbox(id: string, type: string, text: unknown, extra: Partial<InboxItem> = {}): InboxItem {
  let payload: unknown = text;
  if (typeof text === 'string') {
    try { payload = JSON.parse(text); } catch { throw new Error('JSON 형식 아님'); }
  }
  return { id, type, payload, ...extra };
}

/** 반영하고 한 줄 요약을 돌려준다. 형식이 틀리면 Error */
export function applyInboxItem(d: AppState, it: InboxItem, today: ISODate): string {
  const p = it.payload as Record<string, unknown>;
  if (!p || typeof p !== 'object') throw new Error('내용 없음');
  let summary = '';
  switch (it.type) {
    case 'today': // 오늘 갑자기 생긴 일정(이 처리를 모르는 예전 버전은 반영하지 않게 이름을 나눔)
    case 'calendar': {
      const c = p as CalendarPayload;
      const touched: ISODate[] = [], had = new Map(d.events.map((e) => [e.id, e]));
      if (c.range && isDate(c.range.from) && isDate(c.range.to)) {
        const r = c.range;
        const before = d.events.length;
        d.events = d.events.filter((e) => !(e.source !== 'manual' && !e.lesson && e.date >= r.from && e.date <= r.to && (!r.calendar || e.calendar === r.calendar)));
        if (d.events.length !== before) touched.push(r.from);
      }
      let n = 0, fixed = 0;
      for (const raw of c.events ?? []) {
        if (!raw || !raw.title || !isDate(raw.date)) continue;
        const ev: CalEvent = {
          id: String(raw.id ?? `${raw.date}-${raw.start ?? ''}-${raw.title}`),
          title: String(raw.title).slice(0, 80), date: raw.date,
          ...(isDate(raw.endDate) && raw.endDate !== raw.date ? { endDate: raw.endDate } : {}),
          ...(isHM(raw.start) ? { start: hm(raw.start) } : {}),
          ...(isHM(raw.end) ? { end: hm(raw.end) } : {}),
          ...(raw.calendar ? { calendar: String(raw.calendar).slice(0, 30) } : {}),
          busy: raw.busy !== false, source: 'apple',
          ...(raw.note ? { note: String(raw.note).slice(0, 200) } : {}),
        };
        // 오늘 새로 생긴 일정은 지나간 칸을 건드리지 않고 겹친 것만 옮긴다
        if (ev.date === today && !had.has(ev.id) && addTodayEvent(d, ev, today, Date.now())) { n++; fixed++; continue; }
        const i = d.events.findIndex((e) => e.id === ev.id);
        if (i >= 0) d.events[i] = ev; else d.events.push(ev);
        touched.push(ev.date); n++;
      }
      let del = 0;
      for (const id of c.deleted ?? []) {
        const e = d.events.find((x) => x.id === id);
        if (e) { touched.push(e.date); d.events = d.events.filter((x) => x.id !== id); del++; }
      }
      const future = touched.some((x) => x >= today);
      if (future) d.plan = rebuildPlan(d, today, today);
      summary = `캘린더 일정 ${n}개 반영${del ? ` · ${del}개 삭제` : ''}${future || fixed ? ' · 겹친 공부는 다른 날로 다시 배치' : ''}`;
      break;
    }
    case 'news': {
      const kinds: NewsItem['kind'][] = ['delivery', 'book', 'teacher', 'progress', 'calendar', 'note'];
      const kind = kinds.includes(p.kind as NewsItem['kind']) ? (p.kind as NewsItem['kind']) : 'note';
      if (!p.title) throw new Error('소식 제목(title) 없음');
      const n: NewsItem = { id: it.id, at: it.at ?? new Date().toISOString(), kind, title: String(p.title).slice(0, 120), ...(p.detail ? { detail: String(p.detail).slice(0, 400) } : {}) };
      const i = d.news.findIndex((x) => x.id === n.id);
      if (i >= 0) d.news[i] = { ...n, read: d.news[i].read }; else d.news.push(n);
      return `소식: ${n.title}`;
    }
    case 'notes': // 주간 오답 해설(읽을 줄 모르는 예전 버전은 받지 않게 이름을 나눔)
    case 'answers': {
      // Claude가 내 Firebase에 올려 둔 답지 PDF를 목록에 등록(파일은 채점 화면을 열 때 받음)
      const names: string[] = [];
      for (const f of (Array.isArray(p.files) ? p.files : []) as (Partial<MarkFile> & { id?: string })[]) {
        // 이미 있는 답지에 목차만 붙이기
        const had = f?.id ? d.markFiles?.[f.id] : undefined;
        if (had && !f.root && typeof f.index === 'string' && f.index.length >= 32) {
          had.index = f.index;
          if (f.name) had.name = String(f.name).slice(0, 60);
          names.push(had.name);
          continue;
        }
        if (!f?.id || !f.name || typeof f.root !== 'string' || f.root.length < 32 || !(Number(f.chunks) > 0) || !(Number(f.size) > 0)) continue;
        (d.markFiles ??= {})[f.id] = { name: String(f.name).slice(0, 60), file: String(f.file ?? f.name).slice(0, 120), size: Number(f.size), chunks: Number(f.chunks), root: f.root, subject: f.subject === 'sci' || f.subject === 'kor' ? f.subject : 'math', at: it.at ?? new Date().toISOString() };
        names.push(String(f.name));
      }
      if (!names.length) throw new Error('답지 목록 없음');
      summary = `답지 ${names.length}개 연결: ${names.join(', ')}`;
      break;
    }
    case 'todo': {
      if (!p.text) throw new Error('할 일 내용(text) 없음');
      const id = `x-${it.id}`;
      const t = { id, text: String(p.text).slice(0, 120), done: false, ...(isDate(p.due) ? { due: p.due } : {}), ...(p.detail ? { detail: String(p.detail).slice(0, 300) } : {}) };
      const i = d.todos.findIndex((x) => x.id === id);
      if (i >= 0) d.todos[i] = { ...t, done: d.todos[i].done }; else d.todos.push(t);
      summary = `할 일 추가: ${t.text}`;
      break;
    }
    case 'progress': {
      if (!isProgressUpdate(p)) throw new Error('진도 형식(courses/releases) 아님');
      const { changes, unknown } = diffUpdate(d, p);
      applyUpdate(d, p);
      summary = `진도 업데이트 ${changes.length}건 반영${unknown.length ? ` (모르는 강좌 ${unknown.join(', ')})` : ''}`;
      break;
    }
    default:
      throw new Error(`알 수 없는 종류: ${it.type}`);
  }
  // 반영 기록을 '새 소식'에 남긴다
  const kind: NewsItem['kind'] = it.type === 'calendar' || it.type === 'today' ? 'calendar' : it.type === 'progress' ? 'progress' : 'note';
  if (!d.news.some((x) => x.id === it.id)) d.news.push({ id: it.id, at: it.at ?? new Date().toISOString(), kind, title: summary, detail: it.from ? `보낸 곳: ${it.from}` : undefined });
  return summary;
}
