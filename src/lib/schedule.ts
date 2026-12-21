// 요일·날짜별 하루 시간표(블록) 만들기
import { hmToMin, weekday, type ISODate } from './date';
import type { Settings, SubjectId, TrackId } from '../types';

export type DayType = 'school' | 'vac' | 'sun' | 'febschool' | 'holiday' | 'semester' | 'exam' | 'out';

export const DAY_TYPE_LABEL: Record<DayType, string> = {
  school: '등교일',
  vac: '방학',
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
  if (d < '2026-12-30') return d === '2026-12-25' || d === '2026-12-26' ? 'vac' : 'school';
  if (d >= '2027-02-03' && d <= '2027-02-05') return 'febschool';
  if (d >= '2027-03-02') return w === 6 ? 'vac' : 'semester';
  return 'vac';
}

export type BlockKind = 'track' | 'task' | 'meal' | 'coach' | 'catchup';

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
      t('math1', '수학', 'math', 'track', 75, 0, { track: 'math', split: true }),
      t('math2', '수학', 'math', 'track', 165, 1, { track: 'math', split: true, sub: '강의 + 문제 + 워크북' }),
      t('runner', '러너 독서', 'kor', 'task', 35, 1),
      t('kor', '유대종', 'kor', 'track', 55, 2, { track: 'kor-ydj' }),
      t('sci', '통합과학', 'sci', 'track', 90, 2, { track: 'sci' }),
      t('soc', '통합사회', 'soc', 'track', 55, 2, { track: 'soc' }),
    ];
  }
  // 화·목·금
  const list: Tpl[] = [
    t('vocab', '영어 단어', 'eng', 'task', 45, 0, { sub: '매일 시험' }),
    t('math1', '수학', 'math', 'track', 165, 0, { track: 'math', split: true }),
    t('math2', '수학', 'math', 'track', 105, 1, { track: 'math', split: true, sub: '문제 + 워크북' }),
    t('runner', '러너 문학', 'kor', 'task', 25, 1),
    t('kor', '김승리', 'kor', 'track', 70, 1, { track: 'kor-ksr' }),
    t('review', '복습', null, 'task', 25, 2),
    t('sci', '통합과학', 'sci', 'track', 105, 2, { track: 'sci' }),
    t('soc', '통합사회', 'soc', 'track', 70, 2, { track: 'soc' }),
  ];
  if (w === 2 || w === 4) list.push(t('coach', '영어 코칭', 'eng', 'coach', 100, '22:00'));
  return list;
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
  if (type === 'school') {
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
    case 'vac': return vacationTemplate(weekday(d));
    case 'sun': return sundayTemplate();
    case 'school':
    case 'febschool':
    case 'semester': return schoolTemplate(d, type);
    case 'holiday': return holidayTemplate();
    default: return [];
  }
}

/** 하루 블록 목록(시간 계산 + 드래그로 옮긴 시간 반영) */
export function dayBlocks(d: ISODate, settings: Settings, moves?: Record<string, number>): Block[] {
  const type = dayType(d);
  const tpl = templateFor(d);
  if (!tpl.length) return [];
  const meal = settings.mealMinutes;
  const lunch = hmToMin(settings.lunchStart);
  const dinner = hmToMin(settings.dinnerStart);
  const cursor: number[] = [hmToMin(settings.startTime), lunch + meal, dinner + meal];
  const out: Block[] = [];
  const hasDayMeals = type === 'vac' || type === 'holiday';
  if (hasDayMeals) {
    out.push({ key: 'lunch', label: '점심', subject: null, kind: 'meal', minutes: meal, start: lunch, end: lunch + meal });
    out.push({ key: 'dinner', label: '저녁', subject: null, kind: 'meal', minutes: meal, start: dinner, end: dinner + meal });
  }
  for (const b of tpl) {
    let start: number;
    if (typeof b.seg === 'string') start = hmToMin(b.seg);
    else {
      start = cursor[b.seg];
      cursor[b.seg] += b.minutes;
    }
    const { seg: _seg, ...rest } = b;
    void _seg;
    out.push({ ...rest, start, end: start + b.minutes });
  }
  if (moves) {
    for (const blk of out) {
      const m = moves[blk.key];
      if (typeof m === 'number') {
        blk.start = m;
        blk.end = m + blk.minutes;
        blk.moved = true;
      }
    }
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
