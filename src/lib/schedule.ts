// 요일·날짜별 하루 시간표(블록) 만들기
import { addDays, hmToMin, minToHM, weekday, type ISODate } from './date';
import type { CalEvent, Settings, SubjectId, TrackId } from '../types';
import { busyRanges, eventsOn } from './events';
import { HALL_MEALS, openSlots, packHall, PERIODS, pourHall, type HallItem, type Slot } from './hall';

export type DayType = 'school' | 'vac' | 'off' | 'sun' | 'febschool' | 'holiday' | 'semester' | 'exam' | 'out';

/** 학교 안 가고 종일 공부하는 날(방학·방학 전 휴일·학기 중 토요일) */
export const isFullDay = (t: DayType) => t === 'vac' || t === 'off';

export const DAY_TYPE_LABEL: Record<DayType, string> = {
  school: '등교일',
  vac: '방학',
  off: '쉬는 날 · 종일 공부',
  sun: '일요일 · 밀린 것 처리',
  febschool: '등교 · 신규 진도 없음',
  holiday: '설 연휴 · 신규 진도 없음',
  semester: '학기 중',
  exam: '3월 학평',
  out: '계획 기간 밖',
};

export function dayType(d: ISODate): DayType {
  const w = weekday(d);
  if (d < '2026-12-30' || d > '2027-03-24') return 'out';
  if (d === '2027-03-24') return 'exam';
  if (d >= '2027-02-06' && d <= '2027-02-08') return 'holiday';
  if (w === 0) return 'sun';
  if (d >= '2027-02-03' && d <= '2027-02-05') return 'febschool';
  if (d >= '2027-03-02') return w === 6 ? 'off' : 'semester';
  return 'vac';
}

/** 독서실 시작. 이 날부터 일요일·휴일은 시각 없이 할 일 목록만 */
export const HALL_FROM: ISODate = '2027-01-02';
/** 설 대체공휴일, 삼일절 */
const RED_DAYS: ISODate[] = ['2027-02-09', '2027-03-01'];
/** 시각 없이 체크만 하는 날 */
export const isListDay = (d: ISODate) => d >= HALL_FROM && (dayType(d) === 'sun' || dayType(d) === 'holiday' || RED_DAYS.includes(d));
/** 독서실 교시에 맞추는 날(월~토) */
export function isHallDay(d: ISODate, s: Settings): boolean {
  const t = dayType(d);
  return !!s.hallFrom && d >= s.hallFrom && (!s.hallTo || d <= s.hallTo) && !isListDay(d) && (isFullDay(t) || t === 'febschool' || t === 'semester');
}

export type BlockKind = 'track' | 'task' | 'meal' | 'coach' | 'catchup' | 'event';

export interface Block {
  key: string;
  label: string;
  sub?: string;
  subject: SubjectId | null;
  kind: BlockKind;
  track?: TrackId;
  /** 수학처럼 하루 강의를 여러 블록에 나눌 때 */
  split?: boolean;
  minutes: number;
  start: number;
  end: number;
  moved?: boolean;
  /** 독서실 교시 */
  period?: string;
  /** 영어 숙제: 앞 수업이 끝난 뒤(after)부터 다음 수업(by) 전까지 */
  after?: number;
  by?: number;
}

interface Tpl {
  key: string;
  label: string;
  sub?: string;
  subject: SubjectId | null;
  kind: BlockKind;
  track?: TrackId;
  split?: boolean;
  minutes: number;
  /** 0=아침(시작 시각부터) 1=점심 뒤 2=저녁 뒤, 숫자 문자열이면 고정 시각 */
  seg: 0 | 1 | 2 | string;
}

const t = (
  key: string, label: string, subject: SubjectId | null, kind: BlockKind,
  minutes: number, seg: Tpl['seg'], extra: Partial<Tpl> = {},
): Tpl => ({ key, label, subject, kind, minutes, seg, ...extra });

/**
 * 방학 하루(순서대로 이어 붙인다). 수학은 한 덩어리(1강 + 본책 문제를 한 번에).
 * wb = 워크북 칸을 넣을지. 워크북 시작 전이나 방과후 있는 날은 뺀다.
 */
function vacationTemplate(w: number, wb = true, out = false): Tpl[] {
  const coach = w === 2 || w === 4; // 밤 10시 코칭 전에 끝내야 하는 날
  const book = (m: number) => (wb ? [t('mathwb', '수학 워크북', 'math', 'track', m, 0, { track: 'mathwb', sub: '본강 한 단계 뒤 · 실모' })] : []);
  const math = t('math1', '수학', 'math', 'track', 165, 0, { track: 'math', split: true, sub: '강의 → 문제' });
  const vocab = t('vocab', '영어 단어', 'eng', 'task', 45, 0, { sub: '매일 시험' });
  if (w === 1 || w === 3 || w === 6) {
    // 월·수·토 (영어 숙제 있는 날)
    return [
      vocab, math,
      t('enghw', '영어 숙제', 'eng', 'task', 90, 0, { sub: '내일 코칭 대비' }),
      ...book(60),
      t('kor', '유대종', 'kor', 'track', 55, 0, { track: 'kor-ydj' }),
      t('sci', '통합과학', 'sci', 'track', 90, 0, { track: 'sci' }),
      t('soc', '통합사회', 'soc', 'track', 55, 0, { track: 'soc' }),
    ];
  }
  // 화·목·금
  return [
    vocab, math, ...book(coach ? 60 : 105),
    t('kor', '김승리', 'kor', 'track', 70, 0, { track: 'kor-ksr' }),
    t('sci', '통합과학', 'sci', 'track', 105, 0, { track: 'sci' }),
    t('soc', '통합사회', 'soc', 'track', 70, 0, { track: 'soc' }),
    ...(coach && (wb || out) ? [] : [t('review', '복습', null, 'task', 25, 0)]),
    ...(coach ? [t('coach', '영어 코칭', 'eng', 'coach', 100, '22:00')] : []),
  ];
}

function sundayTemplate(): Tpl[] {
  return [
    t('note-math', '오답노트 · 수학', 'math', 'task', 100, '10:00', { sub: '프로젝트에 모은 이번 주 오답' }),
    t('coach', '영어 코칭', 'eng', 'coach', 100, '11:50'),
    t('lunch', '점심', null, 'meal', 100, '13:30'),
    t('note-sci', '오답노트 · 과학·사회', 'sci', 'task', 90, '15:10', { sub: '틀린 이유 한 줄 + 다시 풀기' }),
    t('catchup', '밀린 강의', null, 'catchup', 120, '16:40'),
    t('note-lang', '오답노트 · 국어·영어', 'kor', 'task', 60, '20:00', { sub: '지문 근거 다시 찾기' }),
    t('runner', '러너 문학·독서', 'kor', 'task', 50, '21:00'),
  ];
}

function schoolTemplate(d: ISODate, type: DayType): Tpl[] {
  const w = weekday(d);
  const cut = w === 2 || w === 4; // 밤 10시 코칭 전에 모두 끝나게 조금씩 줄임
  const list: Tpl[] = [t('vocab', '영어 단어', 'eng', 'task', cut ? 30 : 40, 2, { sub: '매일 시험' })];
  if (w === 1 || w === 3) list.push(t('enghw', '영어 숙제', 'eng', 'task', 60, 2));
  list.push(t('math1', '수학', 'math', 'track', cut ? 55 : 60, 2, { track: 'math', split: true }));
  list.push(t('sci', '통합과학', 'sci', 'track', cut ? 45 : 50, 2, { track: 'sci' }));
  if (type === 'school' && d >= '2026-12-29') {
    list.push(t('kor', '김승리', 'kor', 'track', 40, 2, { track: 'kor-ksr' }));
  } else if (type === 'school') {
    list.push(t('kor', '국어', 'kor', 'task', 40, 2));
  } else {
    const ksr = w === 2 || w === 4 || w === 5;
    list.push(t('kor', ksr ? '김승리' : '유대종', 'kor', 'track', cut ? 35 : 40, 2, { track: ksr ? 'kor-ksr' : 'kor-ydj' }));
    list.push(t('soc', '통합사회', 'soc', 'track', cut ? 35 : 40, 2, { track: 'soc' }));
  }
  if (w === 2 || w === 4) list.push(t('coach', '영어 코칭', 'eng', 'coach', 100, '22:00'));
  return list;
}

function holidayTemplate(): Tpl[] {
  return [
    t('vocab', '영어 단어', 'eng', 'task', 30, 0, { sub: '연휴에도 단어만은' }),
    t('free', '자유 · 밀린 것 정리', null, 'task', 120, 1, { sub: '신규 진도 없음' }),
  ];
}

export function templateFor(d: ISODate, wb = true): Tpl[] {
  const type = dayType(d);
  switch (type) {
    case 'vac':
    case 'off': return vacationTemplate(weekday(d), wb);
    case 'sun': return sundayTemplate();
    case 'school':
    case 'febschool':
    case 'semester': return schoolTemplate(d, type);
    case 'holiday': return holidayTemplate();
    default: return [];
  }
}

/** 하루 블록 목록(시간 계산 + 드래그로 옮긴 시간 반영) */
export interface BlockOpts {
  /** 그날 수학 본강 블록 전체 길이(분): 계획된 강에 맞춰 늘이고 줄인다 */
  mathMinutes?: number;
  /** 그날 국어 블록 길이(분): 강의가 길면 늘인다 */
  korMinutes?: number;
  /** 통합과학 소단원 하나: 개념 강의 시간, 문제편 시간(분) */
  sci?: { concept: number; prob: number };
  /** 아직 워크북을 시작하기 전이면 true: 워크북 칸을 뺀다 */
  noWorkbook?: boolean;
  /** 그날 배정된 강이 있어 빼면 안 되는 칸 */
  must?: string[];
}

// ───── 영어 수업(정규 코칭 + 보강)과 숙제 위치 ─────
const regular = (d: ISODate) => templateFor(d).find((b) => b.kind === 'coach');
export const hasRegular = (d: ISODate) => !!regular(d);
export const regularStart = (d: ISODate): number | null => { const r = regular(d); return r ? hmToMin(r.seg as string) : null; };
const bare = ({ seg: _s, ...b }: Tpl) => { void _s; return b; };

/** 그날 영어 수업. 결강이면 정규 코칭을 빼고, 보강과 겹치면 보강으로 바꾼다 */
export function lessonsOn(d: ISODate, events?: CalEvent[]): Block[] {
  const evs = eventsOn(events, d).filter((e) => e.lesson);
  const out: Block[] = evs.filter((e) => e.lesson === 'extra' && e.start && e.end).map((e) => {
    const start = hmToMin(e.start!), end = hmToMin(e.end!);
    return { key: `coach-${e.id}`, label: '영어 보강', ...(e.note ? { sub: e.note } : {}), subject: 'eng', kind: 'coach', minutes: end - start, start, end };
  });
  const r = regular(d);
  if (r && !evs.some((e) => e.lesson === 'cancel')) {
    const start = hmToMin(r.seg as string), end = start + r.minutes;
    if (!out.some((b) => b.start < end && b.end > start)) out.push({ ...bare(r), start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * 영어 숙제를 둘 곳. 보통은 수업 전날, 어제도 수업이었으면 오늘 수업 전, 하루에 두 번이면 두 수업 사이.
 * 전날·당일·다음 날에 보강·결강이 없으면 null(요일 기본 시간표대로).
 */
export function homeworkPlan(d: ISODate, events?: CalEvent[]): { after?: number; by?: number }[] | null {
  const near = [-1, 0, 1].map((n) => addDays(d, n));
  if (!near.some((x) => eventsOn(events, x).some((e) => e.lesson))) return null;
  const [prev, now, next] = near.map((x) => lessonsOn(x, events));
  const out: { after?: number; by?: number }[] = [];
  now.forEach((l, i) => { if (i) out.push({ after: now[i - 1].end, by: l.start }); else if (prev.length) out.push({ by: l.start }); });
  if (!now.length && next.length) out.push({});
  return out;
}
export const hasHomework = (d: ISODate, events?: CalEvent[]) => homeworkPlan(d, events)?.length ?? (templateFor(d).some((b) => b.key === 'enghw') ? 1 : 0);

type Hw = { after?: number; by?: number };
const hwBlock = (w: Hw, i: number, minutes: number) => ({
  key: i ? `enghw${i + 1}` : 'enghw', label: '영어 숙제', subject: 'eng' as SubjectId, kind: 'task' as BlockKind, minutes,
  sub: w.by == null ? '내일 수업 대비' : `오늘 ${minToHM(w.by)} 수업 전까지`, ...w,
});
/** 시각이 묶인 숙제를 빈 교시에 놓는다. 수업 사이는 앞 수업 바로 뒤부터, 아니면 수업 직전 교시 */
export function placeHomework<T extends Omit<Block, 'start' | 'end'>>(b: T, slots: Slot[], first: number): (T & { start: number; end: number; period?: string }) | null {
  const cand = slots.map((s) => ({ ...s, start: Math.max(s.start === first && b.after == null ? s.start + 30 : s.start, b.after ?? 0), end: Math.min(s.end, b.by ?? 1440) })).filter((s) => s.end - s.start >= 30);
  const ok = cand.filter((s) => s.end - s.start >= Math.min(b.minutes, 80));
  const s = b.after != null ? ok[0] : ok.at(-1);
  const pick = s ?? cand.sort((x, y) => y.end - y.start - (x.end - x.start))[0];
  if (!pick) return null;
  const cap = pick.end - pick.start, minutes = cap - b.minutes < 25 ? cap : b.minutes;
  return { ...b, minutes, start: pick.start, end: pick.start + minutes, ...(pick.name ? { period: pick.name } : {}) };
}

export function dayBlocks(d: ISODate, settings: Settings, moves?: Record<string, number>, events?: CalEvent[], opts?: BlockOpts): Block[] {
  const busy = busyRanges(events, d).filter((r) => !r.ev.lesson), hw = homeworkPlan(d, events), lessons = lessonsOn(d, events);
  if (isListDay(d)) return listDay(d, settings, busy, lessons, hw);
  if (isHallDay(d, settings)) return hallDay(d, settings, moves, busy, lessons, hw, opts);
  return hw ? withLessons(plainDay(d, settings, moves, busy, opts), lessons, hw) : plainDay(d, settings, moves, busy, opts);
}

/** 독서실에 안 가는 날: 수업·숙제를 제자리에 끼우고 겹친 공부는 뺀다 */
function withLessons(blocks: Block[], lessons: Block[], hw: Hw[]): Block[] {
  let out = [...blocks.filter((b) => b.kind !== 'coach' && b.key !== 'enghw' && !lessons.some((l) => b.start < l.end && b.end > l.start)), ...lessons];
  hw.forEach((w, i) => {
    const wall = out.filter((b) => b.kind === 'coach' || b.kind === 'event' || b.kind === 'meal');
    const slots = openSlots([{ name: '', start: w.after ?? 600, end: w.by ?? 1320 }], wall);
    const b = placeHomework(hwBlock(w, i, 90), slots, -1);
    if (b) out = [...out.filter((x) => wall.includes(x) || !(x.start < b.end && x.end > b.start)), b];
  });
  return out.sort((a, b) => a.start - b.start);
}

function plainDay(d: ISODate, settings: Settings, moves: Record<string, number> | undefined, busy: Busy, opts?: BlockOpts): Block[] {
  const flow = isFullDay(dayType(d)) ? busy.filter((r) => r.ev.flow) : [];
  const blocks = baseBlocks(d, settings, moves, opts, flow);
  if (!busy.length) return blocks;
  // 일정과 겹치는 공부 블록은 빼고, 일정 자체를 블록으로 보여 준다
  const kept = blocks.filter((b) => !busy.some((r) => !flow.includes(r) && b.start < r.end && b.end > r.start));
  return [...kept, ...evBlocks(busy)].sort((a, b) => a.start - b.start);
}

type Busy = ReturnType<typeof busyRanges>;
const evBlocks = (busy: Busy): Block[] => busy.map((r, i) => ({
  key: `ev-${r.ev.id}-${i}`, label: r.ev.title, sub: r.ev.calendar ? `내 일정 · ${r.ev.calendar}` : '내 일정',
  subject: null, kind: 'event', minutes: r.end - r.start, start: r.start, end: r.end,
}));

/** 할 일 목록만 있는 날. 시각은 순서를 정하는 데만 쓰고 화면에는 안 보인다(코칭 제외) */
function listDay(d: ISODate, settings: Settings, busy: Busy, lessons: Block[], hw: Hw[] | null): Block[] {
  if (busy.some((r) => r.end - r.start >= 1440)) return evBlocks(busy);
  const blocks = layout(d, settings, undefined, undefined, [], 0).filter((b) => b.kind !== 'meal' && b.kind !== 'coach' && !(hw && b.key === 'enghw'));
  if (!blocks.some((b) => b.key === 'vocab')) blocks.push({ key: 'vocab', label: '영어 단어', sub: '매일 시험', subject: 'eng', kind: 'task', minutes: 45, start: 480, end: 525 });
  blocks.push(...lessons);
  (hw ?? []).forEach((w, i) => { const start = w.after ?? (w.by != null ? Math.max(481, w.by - 1) : 900); blocks.push({ ...hwBlock(w, i, 90), start, end: start + 90 }); });
  if (dayType(d) === 'sun') blocks.push({ key: 'fill0', label: SUN_FILL[0].label, sub: SUN_FILL[0].sub, subject: SUN_FILL[0].subject, kind: 'task', minutes: 90, start: 1320, end: 1410 });
  return [...blocks, ...evBlocks(busy)].sort((a, b) => a.start - b.start);
}

/** 줄일 수 있는 최소 시간(분) */
const HALL_MIN: Record<string, number> = { vocab: 25, enghw: 50, enghw2: 50, mathwb: 45, kor: 45, sci: 75, sciprob: 40, soc: 45, runner: 40, review: 20 };
export const hallItem = (b: Omit<Block, 'start' | 'end'>, min?: number): HallItem => {
  const { minutes, ...x } = b;
  return { ...x, want: minutes, min: Math.min(minutes, min ?? HALL_MIN[b.key.split('~')[0]] ?? minutes) };
};
/** 자리가 모자랄 때 빼는 순서(앞에서부터) */
const HALL_DROP = ['review', 'runner', 'mathwb', 'soc', 'kor', 'sci', 'enghw', 'vocab'];

/** 그날 쓸 수 있는 교시. 등교일은 저녁부터, 오전에 학교 일정이 있으면 점심 뒤부터 */
export function hallSlots(d: ISODate, settings: Settings, busy: Busy) {
  const am = busy.filter((r) => r.ev.flow && r.start < 720);
  const from = !isFullDay(dayType(d)) ? 1100 : am.length ? 800 : 0;
  return openSlots(PERIODS.filter((p) => p.start >= from && p.end > p.start && p.end <= endOf(settings)), busy);
}

function hallDay(d: ISODate, settings: Settings, moves: Record<string, number> | undefined, busy: Busy, lessons: Block[], hw: Hw[] | null, opts?: BlockOpts): Block[] {
  const full = isFullDay(dayType(d)), out = busy.some((r) => r.ev.flow);
  let tpl = (full && out ? vacationTemplate(weekday(d), false, true) : templateFor(d, !opts?.noWorkbook)).filter((b) => b.kind !== 'coach' && !(hw && b.key === 'enghw'));
  // 오후만 쓰는 날 영어 숙제가 있으면 여유가 가장 많은 사회를 쉰다
  if (full && out && (hw?.length || tpl.some((b) => b.key === 'enghw'))) tpl = tpl.filter((b) => b.key !== 'soc' || opts?.must?.includes('soc'));
  const fixed: Block[] = evBlocks(busy), items: HallItem[] = [];
  for (const l of lessons) {
    const mv = moves?.[l.key];
    if (typeof mv === 'number') fixed.push({ ...l, start: mv, end: mv + l.minutes, moved: true });
    else if (l.key !== 'coach' || !busy.some((r) => l.start < r.end && l.end > r.start)) fixed.push(l);
  }
  const clash = (a: number, e: number) => busy.some((r) => a < r.end && e > r.start);
  if (full) for (const m of HALL_MEALS) {
    // 학교 일정이 점심에 걸치면 끝난 뒤부터
    const mv = moves?.[m.key];
    const start = typeof mv === 'number' ? mv : Math.max(m.start, ...busy.filter((r) => r.start < m.end && r.end > m.start).map((r) => r.end));
    const end = typeof mv === 'number' ? mv + m.end - m.start : m.end;
    // 보강이 식사에 걸치면 남는 쪽 중 긴 쪽
    const part = typeof mv === 'number' ? [{ start, end }] : openSlots([{ name: '', start, end }], fixed.filter((b) => b.kind === 'coach')).sort((a, b) => b.end - b.start - (a.end - a.start));
    const at = part[0];
    if (at && at.end - at.start >= 20) fixed.push({ key: m.key, label: m.label, subject: null, kind: 'meal', minutes: at.end - at.start, start: at.start, end: at.end, ...(typeof mv === 'number' ? { moved: true } : {}) });
  }
  (hw ?? []).forEach((w, i) => {
    const b = hwBlock(w, i, full ? 90 : 60), mv = moves?.[b.key];
    if (typeof mv === 'number') { fixed.push({ ...b, start: mv, end: mv + b.minutes, moved: true }); return; }
    if (w.by == null) { items.push(hallItem(b)); return; }
    const all = hallSlots(d, settings, busy), open = openSlots(all, fixed);
    // 교시 안에 자리가 없으면 두 수업 사이 아무 빈 시간이라도
    const at = placeHomework(b, open, open[0]?.start ?? -1) ?? placeHomework(b, openSlots([{ name: '', start: w.after ?? 480, end: w.by }], fixed), -1);
    if (at) fixed.push(at);
  });
  for (const { seg, ...b } of tpl) {
    let minutes = b.minutes, min: number | undefined = full ? undefined : Math.round(b.minutes * 0.8);
    if (full && b.track === 'math' && opts?.mathMinutes) minutes = Math.max(30, opts.mathMinutes);
    if (full && b.key === 'kor' && opts?.korMinutes) { minutes = Math.min(100, Math.max(minutes, opts.korMinutes)); min = Math.min(100, Math.max(45, opts.korMinutes)); }
    if (full && b.key === 'sci' && opts?.sci) {
      const { concept, prob } = opts.sci, pb = { ...b, key: 'sciprob', label: '통합과학 문제편', sub: '개념 강의 바로 이어서', minutes: prob }, pm = moves?.sciprob;
      if (typeof pm === 'number') fixed.push({ ...pb, start: pm, end: pm + prob, moved: true }); else items.push(hallItem(pb));
      if (!concept) continue;
      minutes = concept; min = concept;
    }
    const mv = moves?.[b.key], at = typeof mv === 'number' ? mv : typeof seg === 'string' ? hmToMin(seg) : null;
    if (at == null) items.push(hallItem({ ...b, minutes }, min));
    else if (typeof mv === 'number' || !clash(at, at + minutes)) fixed.push({ ...b, minutes, start: at, end: at + minutes, ...(typeof mv === 'number' ? { moved: true } : {}) });
  }
  const slots = openSlots(hallSlots(d, settings, busy), fixed);
  // 매일 시험·숙제와 그날 강이 있는 칸은 빼지 않고 줄인다
  const must = new Set(['vocab', 'enghw', ...(opts?.must ?? [])]);
  let queue = items, laid = packHall(queue, slots);
  while (!laid) {
    const key = HALL_DROP.find((k) => !must.has(k) && queue.some((x) => x.key === k)) ?? (must.has('math1') ? undefined : queue.find((x) => x.key === 'math1')?.key);
    if (!key) { laid = pourHall(queue, slots); break; }
    queue = queue.filter((x) => x.key !== key && !(key === 'sci' && x.key === 'sciprob'));
    laid = packHall(queue, slots);
  }
  return hallFill(d, settings, busy, [...fixed, ...laid], moves);
}

/** 교시에 남은 시간은 복습으로 채운다 */
export function hallFill(d: ISODate, settings: Settings, busy: Busy, blocks: Block[], moves?: Record<string, number>, from = 0): Block[] {
  const out = [...blocks], fills = blocks.filter((b) => b.key.startsWith('fill'));
  const rest = FILL.filter((f) => !fills.some((b) => b.label === f.label));
  let i = 1 + Math.max(-1, ...fills.map((b) => Number(b.key.slice(4))));
  const past = from ? [{ start: 0, end: from }] : [];
  // 영어 숙제 시간이 짧게 잡힌 날은 남는 시간을 숙제에 먼저 쓴다
  const hw = blocks.find((b) => b.key === 'enghw' && b.by == null);
  if (hw && hw.minutes < 80 && isFullDay(dayType(d)) && !fills.some((b) => b.label === hw.label)) rest.unshift({ label: hw.label, sub: '나눠서 하기', subject: 'eng', max: 90 - hw.minutes });
  for (const s of openSlots(hallSlots(d, settings, busy), [...blocks, ...past])) {
    for (let at = s.start; s.end - at >= 15;) {
      const roomLeft = s.end - at;
      const it = roomLeft < 30 || !rest.length ? { label: '단어 다시 보기', sub: '내일 시험 볼 단어', subject: 'eng' as SubjectId, max: 60 } : rest.shift()!;
      const minutes = roomLeft - it.max < 20 ? roomLeft : it.max, key = `fill${i++}`, mv = moves?.[key], start = typeof mv === 'number' ? mv : at;
      out.push({ key, label: it.label, sub: it.sub, subject: it.subject, kind: 'task', minutes, start, end: start + minutes, period: s.name, ...(typeof mv === 'number' ? { moved: true, period: undefined } : {}) });
      at += minutes;
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 소단원이 긴 날은 진도가 코칭(밤 10시)·자정을 넘지 않게 식사(최소 1시간), 그다음 통합과학(90분)·통합사회(55분)를 줄인다 */
const endOf = (s: Settings) => hmToMin(s.endTime || '00:00') || 1440;

/** 저녁 뒤 남는 시간을 끝내는 시각까지 채우는 공부(앞에서부터) */
const FILL: { label: string; sub: string; subject: SubjectId; max: number }[] = [
  { label: '수학 오답', sub: '본책 틀린 문제 다시 풀기', subject: 'math', max: 90 },
  { label: '통합과학 오답', sub: '문제편 틀린 문제 다시 풀기', subject: 'sci', max: 60 },
  { label: '국어 복습', sub: '오늘 강의 지문 다시 읽기', subject: 'kor', max: 60 },
  { label: '통합사회 복습', sub: '개념 다시 보기 · 문제', subject: 'soc', max: 60 },
];

/** 일요일 밤: 정리한 오답을 다시 풀고 마무리 */
const SUN_FILL: typeof FILL = [
  { label: '오답 다시 풀기', sub: '이번 주 정리한 문제만', subject: 'math', max: 90 },
];

/** redo: 잠 기록 뒤 다시 채울 때. from부터, all이면 저녁 전 빈틈도 */
export function fillEvening(d: ISODate, settings: Settings, blocks: Block[], moves?: Record<string, number>, redo?: { from: number; all: boolean }): Block[] {
  const type = dayType(d);
  if (d < '2026-12-30' || type === 'holiday' || type === 'exam' || !blocks.length) return blocks;
  const out = [...blocks];
  const end = endOf(settings);
  const dinner = blocks.find((b) => b.key === 'dinner');
  let at = dinner ? dinner.end : type === 'sun' ? hmToMin('20:00') : blocks[0].start;
  const used = new Set(blocks.filter((b) => b.key.startsWith('fill')).map((b) => b.label));
  const rest = (type === 'sun' ? SUN_FILL : FILL).filter((f) => !used.has(f.label));
  if (redo) at = redo.all ? redo.from : Math.max(at, redo.from);
  let i = 1 + Math.max(-1, ...blocks.filter((b) => b.key.startsWith('fill')).map((b) => Number(b.key.slice(4))));
  const fill = (to: number) => {
    while (to - at >= 15) {
      const room = to - at;
      // 30분이 안 되는 자투리는 단어로
      const it = room < 30 || !rest.length ? { label: '단어 다시 보기', sub: '내일 시험 볼 단어', subject: 'eng' as SubjectId, max: 60 } : rest.shift()!;
      const minutes = room - it.max < 15 ? room : it.max;
      const key = `fill${i++}`;
      const mv = moves?.[key];
      const start = typeof mv === 'number' ? mv : at;
      out.push({ key, label: it.label, sub: it.sub, subject: it.subject, kind: 'task', minutes, start, end: start + minutes, ...(typeof mv === 'number' ? { moved: true } : {}) });
      at += minutes;
    }
  };
  for (const b of [...blocks].sort((x, y) => x.start - y.start)) {
    if (b.end <= at) continue;
    fill(Math.min(b.start, end));
    at = Math.max(at, b.end);
  }
  fill(end);
  return out.sort((x, y) => x.start - y.start);
}

function baseBlocks(d: ISODate, settings: Settings, moves?: Record<string, number>, opts?: BlockOpts, around: { start: number; end: number }[] = []): Block[] {
  let blocks: Block[] = [];
  for (const squeeze of [0, 1, 2, 3]) {
    blocks = layout(d, settings, moves, opts, around, squeeze);
    const coach = blocks.find((b) => b.key === 'coach');
    const late = blocks.some((b) => b.end > endOf(settings) || (coach && b.start >= coach.end));
    if (!isFullDay(dayType(d)) || !late) break;
  }
  return fillEvening(d, settings, blocks, moves);
}

function layout(d: ISODate, settings: Settings, moves: Record<string, number> | undefined, opts: BlockOpts | undefined, around: { start: number; end: number }[], squeeze: number): Block[] {
  const type = dayType(d);
  let tpl = around.length ? vacationTemplate(weekday(d), false, true) : templateFor(d, !opts?.noWorkbook);
  if (opts?.mathMinutes && isFullDay(type)) {
    // 수학 본강 블록을 그날 분량에 맞춰 비율대로 늘이거나 줄인다(5분 단위)
    const math = tpl.filter((b) => b.track === 'math');
    const total = math.reduce((a, b) => a + b.minutes, 0);
    if (total > 0) {
      let left = opts.mathMinutes;
      tpl = tpl.map((b) => {
        if (b.track !== 'math') return b;
        const last = b === math[math.length - 1];
        const m = last ? left : Math.max(30, Math.round((b.minutes * opts.mathMinutes!) / total / 5) * 5);
        left -= m;
        return { ...b, minutes: Math.max(30, m) };
      });
    }
  }
  if (opts?.korMinutes && isFullDay(type)) tpl = tpl.map((b) => (b.key === 'kor' ? { ...b, minutes: Math.max(b.minutes, opts.korMinutes!) } : b));
  if (!tpl.length) return [];
  if (squeeze > 1) tpl = tpl.map((b) => (b.key === 'sci' ? { ...b, minutes: Math.min(90, b.minutes) } : b));
  if (squeeze > 2) tpl = tpl.map((b) => (b.key === 'soc' ? { ...b, minutes: Math.min(55, b.minutes) } : b));
  const meal = squeeze ? Math.min(60, settings.mealMinutes) : settings.mealMinutes;
  const lunch = hmToMin(settings.lunchStart);
  const dinner = hmToMin(settings.dinnerStart);
  const cursor: number[] = [hmToMin(settings.startTime), lunch + meal, dinner + meal];
  const out: Block[] = [];
  // 종일 공부하는 날의 식사는 정해진 시각 무렵, 하던 덩어리가 끝난 뒤에(직접 옮긴 식사는 그 시각 그대로)
  const waiting: { key: string; label: string; at: number; len: number }[] = [];
  if (isFullDay(type) || type === 'holiday') {
    for (const m of [
      { key: 'lunch', label: '점심', at: lunch, len: around.length ? Math.min(60, meal) : meal }, // 나갔다 오는 날은 한 시간
      { key: 'dinner', label: '저녁', at: dinner, len: meal },
    ]) {
      if (isFullDay(type) && typeof moves?.[m.key] !== 'number') waiting.push(m);
      else out.push({ key: m.key, label: m.label, subject: null, kind: 'meal', minutes: m.len, start: m.at, end: m.at + m.len });
    }
  }
  // 고정 블록(식사·고정 시각·직접 옮긴 블록)을 먼저 두고, 나머지는 각 구간에서 순서대로 흘려 넣되
  // 고정 블록과 겹치면 그 뒤로 민다 → 어떤 설정값에서도 블록끼리 겹치지 않음
  const anchors: { start: number; end: number }[] = [...out.map((b) => ({ start: b.start, end: b.end })), ...around.map((r) => ({ start: r.start, end: r.end }))];
  const flow: Tpl[] = [];
  for (const b of tpl) {
    const { seg: _seg, ...rest } = b;
    void _seg;
    const mv = moves?.[b.key];
    if (typeof mv === 'number') {
      out.push({ ...rest, start: mv, end: mv + b.minutes, moved: true });
      anchors.push({ start: mv, end: mv + b.minutes });
    } else if (typeof b.seg === 'string') {
      const st = hmToMin(b.seg);
      out.push({ ...rest, start: st, end: st + b.minutes });
      anchors.push({ start: st, end: st + b.minutes });
    } else flow.push(b);
  }
  // 식사 블록도 옮길 수 있게
  for (const blk of out) {
    const m = moves?.[blk.key];
    if (blk.kind === 'meal' && typeof m === 'number') {
      const a = anchors.find((x) => x.start === blk.start && x.end === blk.end);
      blk.start = m; blk.end = m + blk.minutes; blk.moved = true;
      if (a) { a.start = blk.start; a.end = blk.end; }
    }
  }
  /** from부터 minutes만큼 고정 블록과 안 겹치는 첫 시각 */
  const freeAt = (from: number, minutes: number) => {
    let st = from;
    for (let guard = 0; guard < 20; guard++) {
      const hit = anchors.find((a) => st < a.end && st + minutes > a.start);
      if (!hit) break;
      st = hit.end;
    }
    return st;
  };
  const eat = (from: number) => {
    const m = waiting.shift()!;
    const st = freeAt(Math.max(from, m.at - 60), m.len);
    out.push({ key: m.key, label: m.label, subject: null, kind: 'meal', minutes: m.len, start: st, end: st + m.len });
    anchors.push({ start: st, end: st + m.len });
    return st + m.len;
  };
  for (const b of flow) {
    const seg = b.seg as number;
    let st = freeAt(cursor[seg], b.minutes);
    // 식사 시각이 됐거나, 이 덩어리를 하고 나면 식사가 너무(점심 1시간 45분, 저녁 1시간 반 넘게) 늦어지면 먼저 먹는다
    while (waiting.length && (st >= waiting[0].at || st + b.minutes > waiting[0].at + (waiting[0].key === 'lunch' ? 105 : 90))) st = freeAt(eat(st), b.minutes);
    const { seg: _seg, ...rest } = b;
    void _seg;
    out.push({ ...rest, start: st, end: st + b.minutes });
    anchors.push({ start: st, end: st + b.minutes });
    cursor[seg] = st + b.minutes;
  }
  while (waiting.length) eat(Math.max(cursor[0], waiting[0].at));
  return out.sort((a, b) => a.start - b.start);
}

/** 수학처럼 하루 강을 여러 블록에 나눌 때: 블록 길이 비율로 배분 */
export function splitLectures<T>(items: T[], blocks: Block[]): Map<string, T[]> {
  const res = new Map<string, T[]>();
  const total = blocks.reduce((s, b) => s + b.minutes, 0);
  let idx = 0;
  blocks.forEach((b, i) => {
    const isLast = i === blocks.length - 1;
    const n = isLast ? items.length - idx : Math.round((items.length * b.minutes) / total);
    res.set(b.key, items.slice(idx, idx + Math.max(0, n)));
    idx += Math.max(0, n);
  });
  return res;
}
