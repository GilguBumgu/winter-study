// 요일·날짜별 하루 시간표(블록) 만들기
import { hmToMin, weekday, type ISODate } from './date';
import type { CalEvent, Settings, SubjectId, TrackId } from '../types';
import { busyRanges } from './events';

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
  if (d < '2026-12-21' || d > '2027-03-24') return 'out';
  if (d === '2027-03-24') return 'exam';
  if (d >= '2027-02-06' && d <= '2027-02-08') return 'holiday';
  if (w === 0) return 'sun';
  if (d < '2026-12-30') return d === '2026-12-25' || d === '2026-12-26' ? 'off' : 'school';
  if (d >= '2027-02-03' && d <= '2027-02-05') return 'febschool';
  if (d >= '2027-03-02') return w === 6 ? 'off' : 'semester';
  return 'vac';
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

function vacationTemplate(w: number): Tpl[] {
  if (w === 1 || w === 3 || w === 6) {
    // 월·수·토 (영어 숙제 있는 날)
    return [
      t('vocab', '영어 단어', 'eng', 'task', 45, 0, { sub: '매일 시험' }),
      t('enghw', '영어 숙제', 'eng', 'task', 90, 0, { sub: '내일 코칭 대비' }),
      t('math1', '수학 개념', 'math', 'track', 75, 0, { track: 'math', split: true, sub: '세트 앞 강' }),
      t('math2', '수학 문풀', 'math', 'track', 105, 1, { track: 'math', split: true, sub: '세트 뒤 강 + 문제' }),
      t('mathwb', '수학 워크북', 'math', 'track', 60, 1, { track: 'mathwb', sub: '본강 한 단계 뒤 · 실모' }),
      t('runner', '러너 독서', 'kor', 'task', 35, 1),
      t('kor', '유대종', 'kor', 'track', 55, 2, { track: 'kor-ydj' }),
      t('sci', '통합과학', 'sci', 'track', 90, 2, { track: 'sci' }),
      t('soc', '통합사회', 'soc', 'track', 55, 2, { track: 'soc' }),
    ];
  }
  // 화·목·금
  const list: Tpl[] = [
    t('vocab', '영어 단어', 'eng', 'task', 45, 0, { sub: '매일 시험' }),
    t('math1', '수학 세트', 'math', 'track', 165, 0, { track: 'math', split: true, sub: '개념 강 → 문풀 강' }),
    t('mathwb', '수학 워크북', 'math', 'track', 105, 1, { track: 'mathwb', sub: '본강 한 단계 뒤 · 실모' }),
    t('runner', '러너 문학', 'kor', 'task', 25, 1),
    t('kor', '김승리', 'kor', 'track', 70, 1, { track: 'kor-ksr' }),
    t('review', '복습', null, 'task', 25, 2),
    t('sci', '통합과학', 'sci', 'track', 105, 2, { track: 'sci' }),
    t('soc', '통합사회', 'soc', 'track', 70, 2, { track: 'soc' }),
  ];
  if (w === 2 || w === 4) list.push(t('coach', '영어 코칭', 'eng', 'coach', 100, '22:00'));
  return list;
}

/** 방과후처럼 낮에 나갔다 오는 날: 강의는 그대로 두고 워크북·복습을 빼고, 수학은 둘로 나눠 빈 시간에 채운다 */
function flowTemplate(w: number): Tpl[] {
  const by = new Map(vacationTemplate(w).map((b) => [b.key, b]));
  by.set('math1', t('math1', '수학 개념', 'math', 'track', 60, 0, { track: 'math', split: true, sub: '세트 앞 강' }));
  by.set('math2', t('math2', '수학 문풀', 'math', 'track', 105, 1, { track: 'math', split: true, sub: '세트 뒤 강 + 문제' }));
  by.set('runner', { ...by.get('runner')!, minutes: 25 });
  return ['vocab', 'math1', 'math2', 'kor', 'runner', 'enghw', 'sci', 'soc', 'coach'].flatMap((k) => by.get(k) ?? []);
}

function sundayTemplate(): Tpl[] {
  return [
    t('mock', '통합과학 실모', 'sci', 'task', 80, '09:00', { sub: 'J&B 800제 기본 모의고사' }),
    t('mockrev', '실모 오답', 'sci', 'task', 90, '10:20'),
    t('coach', '영어 코칭', 'eng', 'coach', 100, '11:50'),
    t('lunch', '점심', null, 'meal', 100, '13:30'),
    t('catchup', '밀린 강의', null, 'catchup', 120, '15:10'),
    t('mathwrong', '수학 오답', 'math', 'task', 60, '17:10'),
  ];
}

function schoolTemplate(d: ISODate, type: DayType): Tpl[] {
  const w = weekday(d);
  const list: Tpl[] = [t('vocab', '영어 단어', 'eng', 'task', 40, 2, { sub: '매일 시험' })];
  if (w === 1 || w === 3) list.push(t('enghw', '영어 숙제', 'eng', 'task', 60, 2));
  list.push(t('math1', '수학', 'math', 'track', 60, 2, { track: 'math', split: true }));
  list.push(t('sci', '통합과학', 'sci', 'track', 50, 2, { track: 'sci' }));
  if (type === 'school' && d >= '2026-12-29') {
    list.push(t('kor', '김승리', 'kor', 'track', 40, 2, { track: 'kor-ksr' }));
  } else if (type === 'school') {
    list.push(t('kor', '강기본 잔여', 'kor', 'task', 40, 2, { sub: '방학 전까지 마저 끝내기' }));
  } else {
    const ksr = w === 2 || w === 4 || w === 5;
    list.push(t('kor', ksr ? '김승리' : '유대종', 'kor', 'track', 40, 2, { track: ksr ? 'kor-ksr' : 'kor-ydj' }));
    list.push(t('soc', '통합사회', 'soc', 'track', 40, 2, { track: 'soc' }));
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

export function templateFor(d: ISODate): Tpl[] {
  const type = dayType(d);
  switch (type) {
    case 'vac':
    case 'off': return vacationTemplate(weekday(d));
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
}

export function dayBlocks(d: ISODate, settings: Settings, moves?: Record<string, number>, events?: CalEvent[], opts?: BlockOpts): Block[] {
  const busy = busyRanges(events, d);
  const flow = isFullDay(dayType(d)) ? busy.filter((r) => r.ev.flow) : [];
  const blocks = baseBlocks(d, settings, moves, opts, flow);
  if (!busy.length) return blocks;
  // 일정과 겹치는 공부 블록은 빼고, 일정 자체를 블록으로 보여 준다
  const kept = blocks.filter((b) => !busy.some((r) => !flow.includes(r) && b.start < r.end && b.end > r.start));
  const evBlocks: Block[] = busy.map((r, i) => ({
    key: `ev-${r.ev.id}-${i}`, label: r.ev.title, sub: r.ev.calendar ? `내 일정 · ${r.ev.calendar}` : '내 일정',
    subject: null, kind: 'event', minutes: r.end - r.start, start: r.start, end: r.end,
  }));
  return [...kept, ...evBlocks].sort((a, b) => a.start - b.start);
}

function baseBlocks(d: ISODate, settings: Settings, moves?: Record<string, number>, opts?: BlockOpts, around: { start: number; end: number }[] = []): Block[] {
  const type = dayType(d);
  let tpl = around.length ? flowTemplate(weekday(d)) : templateFor(d);
  if (opts?.mathMinutes && isFullDay(type)) {
    // 수학 본강 블록(개념·문풀)을 그날 분량에 맞춰 비율대로 늘이거나 줄인다(5분 단위)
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
  if (!tpl.length) return [];
  const meal = settings.mealMinutes;
  const lunch = hmToMin(settings.lunchStart);
  const dinner = hmToMin(settings.dinnerStart);
  const cursor: number[] = [hmToMin(settings.startTime), lunch + meal, dinner + meal];
  const out: Block[] = [];
  const hasDayMeals = isFullDay(type) || type === 'holiday';
  if (hasDayMeals) {
    // 나갔다 오는 날 점심은 한 시간. 식사가 일정과 겹치면 일정이 끝난 뒤로
    const eat = (key: string, label: string, at: number, len: number) => {
      const hit = around.find((r) => at < r.end && at + len > r.start);
      // 일정이 식사 직전(1시간 안)에 끝나면 돌아와서 바로 먹는다
      const near = around.find((r) => r.end <= at && at - r.end <= 60);
      const st = hit ? hit.end : near ? near.end : at;
      out.push({ key, label, subject: null, kind: 'meal', minutes: len, start: st, end: st + len });
    };
    eat('lunch', '점심', lunch, around.length ? Math.min(60, meal) : meal);
    eat('dinner', '저녁', dinner, meal);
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
  for (const b of flow) {
    let st = around.length ? cursor[0] : cursor[b.seg as number]; // 나갔다 오는 날은 앞에서부터 들어가는 빈 시간에
    for (let guard = 0; guard < 20; guard++) {
      const hit = anchors.find((a) => st < a.end && st + b.minutes > a.start);
      if (!hit) break;
      st = hit.end;
    }
    const { seg: _seg, ...rest } = b;
    void _seg;
    out.push({ ...rest, start: st, end: st + b.minutes });
    anchors.push({ start: st, end: st + b.minutes });
    if (!around.length) cursor[b.seg as number] = st + b.minutes;
  }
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
