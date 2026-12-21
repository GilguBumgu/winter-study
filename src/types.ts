import type { ISODate } from './lib/date';

export type SubjectId = 'kor' | 'math' | 'eng' | 'sci' | 'soc';
export type TrackId = 'math' | 'sci' | 'soc' | 'kor-ksr' | 'kor-ydj';

export interface Course {
  id: string;
  subject: SubjectId;
  teacher: string;
  name: string;
  stage?: string;
  platform: 'mega' | 'mimac' | 'none';
  /** null = 강 수 미정 */
  totalLectures: number | null;
  avgMinutes?: number;
  /** false = 강의 미출시(출시 대기) */
  released: boolean;
  /** 개강일 — 이 날 이전엔 배치하지 않음 */
  openDate?: ISODate;
  /** 현재 공개된 강 수(현장ver. 등). 비워두면 전체 공개로 봄 */
  availableLectures?: number | null;
  endDate?: ISODate;
  /** 앱에서 숨김(계획에 없음) */
  hidden?: boolean;
  /** 안 듣기로 결정 */
  skip?: boolean;
  /** 강의가 아니라 예정 항목(텍스트만) */
  upcoming?: string;
  /** 진도 칸이 없는 항목(월간지 등) */
  noLectures?: boolean;
  track?: TrackId;
  /** 같은 트랙 안에서의 순서 */
  order?: number;
  /** 'fixed' = 하루 정해진 강 수, 'spread' = 목표일까지 균등 배분 */
  mode?: 'fixed' | 'spread';
  /** 3/24 학평 범위 강: 'all' | 끝 강 번호 | 'setting'(설정값) */
  critical?: 'all' | number | 'setting';
  /** 선택 수강 */
  optional?: boolean;
  note?: string;
}

export interface CourseProgress {
  /** 강 번호 → 완료한 날짜 */
  done: Record<number, ISODate>;
  sitePercent?: number | null;
  siteCheckedAt?: string;
  siteSource?: string;
}

export type PlanDays = Record<ISODate, Record<string, number[]>>;

export interface Plan {
  generatedAt: string;
  from: ISODate;
  days: PlanDays;
  /** 3/23까지 자리가 없어 3/24 이후로 밀린 강 */
  overflow: Record<string, number[]>;
  criticalFirst: boolean;
}

export interface Session {
  id: string;
  subject: SubjectId;
  date: ISODate;
  /** epoch ms */
  start: number;
  minutes: number;
  manual?: boolean;
}

export interface TimerState {
  subject: SubjectId;
  /** 마지막으로 재생을 시작한 시각(epoch ms). null이면 일시정지 */
  runningSince: number | null;
  accumulatedMs: number;
  firstStart: number;
}

export type BookStatus = 'owned' | 'ordered' | 'cart' | 'none' | 'deciding' | 'optional';

export interface Book {
  id: string;
  name: string;
  price: string;
  status: BookStatus;
  note?: string;
}

export interface Todo {
  id: string;
  text: string;
  due?: ISODate;
  done: boolean;
  detail?: string;
}

export interface Settings {
  startTime: string;
  lunchStart: string;
  dinnerStart: string;
  mealMinutes: number;
  speed: number;
  mathPerDay: number;
  sciPerDay: number;
  sundayCatchup: number;
  ideaStatPermUpTo: number;
  dailyTargetHours: number;
  spreadTarget: ISODate;
}

export interface AppState {
  version: 1;
  createdAt: string;
  courses: Course[];
  progress: Record<string, CourseProgress>;
  plan: Plan;
  baseline: PlanDays;
  /** 기준선을 다시 잡았을 때의 시작 진도(없으면 seed 값) */
  baselineInitial?: Record<string, number>;
  blockDone: Record<ISODate, Record<string, boolean>>;
  blockMoves: Record<ISODate, Record<string, number>>;
  sessions: Session[];
  timer: TimerState | null;
  vocab: Record<ISODate, { score: number | null; total: number | null }>;
  books: Book[];
  todos: Todo[];
  settings: Settings;
}

export const SUBJECTS: { id: SubjectId; name: string }[] = [
  { id: 'kor', name: '국어' },
  { id: 'math', name: '수학' },
  { id: 'eng', name: '영어' },
  { id: 'sci', name: '통합과학' },
  { id: 'soc', name: '통합사회' },
];

export const SUBJECT_NAME: Record<SubjectId, string> = {
  kor: '국어',
  math: '수학',
  eng: '영어',
  sci: '통합과학',
  soc: '통합사회',
};
