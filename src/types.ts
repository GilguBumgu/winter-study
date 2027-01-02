import type { MarkRec } from './lib/answers';
import type { ISODate } from './lib/date';
import type { Block } from './lib/schedule';

export type SubjectId = 'kor' | 'math' | 'eng' | 'sci' | 'soc';
export type TrackId = 'math' | 'mathwb' | 'sci' | 'soc' | 'kor-ksr' | 'kor-ydj';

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
  /** 순차 업로드: from부터 매주 perWeek강씩 올라옴(그 전 강은 배치하지 않음) */
  uploads?: { from: ISODate; perWeek: number };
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
  /** 소단원 마지막 강 번호들(과학: 한 번에 소단원 하나씩) */
  unitEnds?: number[];
  /** 이 강좌(본강)를 다 들은 다음 날부터 시작(워크북·실모 순서) */
  after?: string;
  /** 강마다 강의 길이(분, 1배속). 하루 분량을 시간으로 맞출 때 */
  lecMinutes?: number[];
  /** 이 날 전까지는 국어 시간을 전부, 이 날부터는 유대종 시간(월·수·토)만 쓰는 강좌 */
  bothUntil?: ISODate;
  /** 이 강좌가 끝나면 더 넣지 않음(실모는 IDEA 미적 기간에만) */
  until?: string;
  /** 이 요일에만(0=일 … 6=토) */
  weekdays?: number[];
  /** 하루 최대 개수(실모 1회 등) */
  perDay?: number;
  /** 진도 단위 이름(기본 '강') */
  unit?: string;
  /** 칸마다 이름(워크북 소단원·쪽수 등) — 있으면 번호 대신 보여 줌 */
  labels?: string[];
  /** 세트(2강) 하나에 걸리는 분: [앞 절반, 뒤 절반] — 뒤로 갈수록 어려워짐 */
  setMinutes?: [number, number];
  /** 문풀·해설 강은 틀린 것만 골라 봄(전부 듣지 않음) */
  selective?: string;
  /** 사이트 강의 목록에서 확인한 문풀(단원 마무리·[문제편]) 강 번호 */
  probLectures?: number[];
  /** 선택 수강 */
  optional?: boolean;
  note?: string;
}

export interface CourseProgress {
  /** 강 번호 → 완료한 날짜 */
  done: Record<number, ISODate>;
  /** 안 듣기로 한 강(골라 듣는 문풀·해설 강) → 표시한 날짜. 진도·계획에선 끝낸 것으로 친다 */
  skip?: Record<number, ISODate>;
  /** 문풀 강 표시(완강 계산·계획엔 그대로 포함, 표시용) */
  prob?: Record<number, true>;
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
  /** 공부일(새벽 5시 기준). 시각 없는 직접 입력은 이 날짜로만 센다 */
  date: ISODate;
  /** epoch ms */
  start: number;
  /** epoch ms. 있으면 시간은 start~end로 계산(5시 경계에서 나눔) */
  end?: number;
  /** 예전 기록·직접 입력용 분 */
  minutes: number;
  manual?: boolean;
  courseId?: string;
  lecture?: number;
  memo?: string;
}

export interface TimerState {
  subject: SubjectId;
  courseId?: string;
  lecture?: number;
  memo?: string;
  /** 지금 구간을 시작한 시각(epoch ms). null이면 일시정지 */
  runningSince: number | null;
  /** 이 타이머에서 이미 끝난 구간들의 합 */
  accumulatedMs: number;
  firstStart: number;
  /** 타이머를 켠 기기(자리 비움 감지는 이 기기에서만) */
  device?: string;
  /** 화면을 벗어난 시각 */
  hiddenAt?: number | null;
  /** 마지막으로 화면을 본 시각(9시간 경고용) */
  lastSeen?: number;
  /** 이 구간에 대해 '잠들지 않았어요'를 누름 */
  warnDismissed?: number;
  /** 자동으로 멈춘 이유(화면에 한 번 알려 줌) */
  autoPaused?: { at: number; awayMs: number };
  /** 영어 타이머 중 사전을 연 시각: 이때 화면을 떠나도 공부시간으로 인정(최대 DICT_MAX_MIN분) */
  dictSince?: number;
  /** 단어 외우기 타이머: 다른 단어 앱으로 나가 있어도 자동으로 멈추지 않음 */
  words?: boolean;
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
  /** 하루 공부를 끝내는 시각('00:00' = 밤 12시). 남는 저녁 시간은 여기까지 복습·문제 풀이로 채운다 */
  endTime: string;
  lunchStart: string;
  dinnerStart: string;
  mealMinutes: number;
  speed: number;
  /** 수학 하루 세트 수(1세트 = 개념 강 + 문풀 강, 약 3시간) */
  mathSetsPerDay: number;
  /** 예전 값(안 씀) */
  mathPerDay?: number;
  sciPerDay: number;
  sundayCatchup: number;
  ideaStatPermUpTo: number;
  dailyTargetHours: number;
  /** 수학 세트(2강) 기본 시간(분) — 킥오프처럼 따로 정한 강좌는 그 값 */
  mathSetMinutes?: number;
  /** 화면을 벗어나고 이 초가 지나면 자동 일시정지(인강 선택 시 제외). 0이면 끔 */
  idlePauseSec: number;
  /** 한 구간이 이 시간을 넘으면 '잠드셨나요?' */
  longSessionWarnHours: number;
  /** 'light' | 'dark' | 'system' */
  theme?: 'light' | 'dark' | 'system';
  /** 바깥에서 들어온 변경: 'auto' 바로 반영, 'review' 확인 후 반영 */
  inboxMode?: 'auto' | 'review';
  spreadTarget: ISODate;
  /** 관리형 독서실에 다니는 기간(교시에 맞춰 배치). 끝을 비우면 계속 */
  hallFrom?: ISODate;
  hallTo?: ISODate;
}

/** 내 일정(애플 캘린더 등). busy면 그 시간 공부 블록을 빼고 계획을 다시 짠다 */
export interface CalEvent {
  id: string;
  date: ISODate;
  /** 여러 날 일정의 마지막 날 */
  endDate?: ISODate;
  /** 'HH:MM'. 없으면 종일 */
  start?: string;
  end?: string;
  title: string;
  /** 캘린더 이름(예: 개인, 학교) */
  calendar?: string;
  /** false면 표시만(공부 시간에 영향 없음) */
  busy?: boolean;
  /** 겹친 공부를 빼지 않고 그날 앞뒤 빈 시간으로 밀어 맞춘다(방과후처럼 매일 있는 일정) */
  flow?: boolean;
  /** 여러 날 반복되는 일정 묶음 이름 */
  series?: string;
  source?: 'apple' | 'manual' | 'claude' | 'academy';
  note?: string;
  /** 영어 학원 시간표에서 온 것: 보강 / 정규 수업이 없는 날 */
  lesson?: 'extra' | 'cancel';
}

/** 외부(캘린더 AI·Claude)에서 들어온 소식(배송·입고·선생님 공지 등) */
export interface NewsItem {
  id: string;
  at: string;
  kind: 'delivery' | 'book' | 'teacher' | 'progress' | 'calendar' | 'note';
  title: string;
  detail?: string;
  read?: boolean;
}

export interface MarkFile { name: string; file: string; size: number; chunks: number; root: string; subject: SubjectId; at: string; /** Claude가 읽어 둔 목차(정답·해설 자리)를 넣은 곳의 열쇠. 글자가 없는 스캔본용 */ index?: string; /** 모든 기기에서 뺌(다른 기기도 따라 빼도록 표시만 남김) */ gone?: boolean }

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
  events: CalEvent[];
  news: NewsItem[];
  /** 이미 적용한 데이터 고침 이름(한 번만 적용) */
  patches?: string[];
  /** 워드마스터 스스로 하기 계획(학원 진도에 워드마스터가 없을 때) */
  wordMaster?: WordMaster;
  /** 단어 체크리스트: 친 단어 키 → 친 날(수업 단어 L:날짜:이름, 워드마스터 W:뜻/철자:번호) */
  wordChecks?: Record<string, ISODate>;
  /** 워드마스터 오늘 Day 직접 맞춤(뜻/철자 따로). 없으면 학원 진도 시작 번호 */
  wmStart?: Record<string, number>;
  /** 오늘 공부 마무리 기록(날짜별) */
  reviews?: Record<ISODate, DayReview>;
  /** 교재 채점 기록 (교재 → 묶음 → 기록). 정답·해설 내용은 저장하지 않음 */
  marks?: Record<string, Record<string, MarkRec>>;
  /** 기기끼리 이어 쓰는 답지 PDF 목록. 파일은 내 Firebase에 조각으로 있고, 여기엔 찾는 열쇠만 */
  markFiles?: Record<string, MarkFile>;
  /** 교재마다 채점을 시작할 묶음(그 앞은 이미 채점한 것으로 봄) */
  markFrom?: Record<string, string>;
  /** 영어 시간표(보강)를 마지막으로 반영한 자료의 시각 */
  lessonsAt?: number;
  /** 잠 기록 */
  sleeps?: SleepLog[];
  /** 잠 때문에 다시 짠 그날 시간표(있으면 요일 기본 시간표 대신) */
  dayFix?: Record<ISODate, Block[]>;
  /** 내신(과목별) */
  grades?: SchoolGrade[];
  /** 모의고사 */
  mocks?: MockScore[];
  /** 대학 찾기에서 담은 관심 학과 (id = 대학|학과) */
  favDepts?: { id: string; u: string; h: string }[];
  /** 정시 목표 (id = 대학, unit = 모집단위) */
  jungsiGoal?: { id: string; unit: string; mixed?: boolean };
  /** 동기화로 연결된 기기들 */
  devices?: Record<string, DeviceInfo>;
  /** 기기 관리 칸 비밀번호(되돌릴 수 없는 값) */
  deviceLock?: { salt: string; hash: string };
  settings: Settings;
}

export interface SleepLog {
  id: string;
  /** 잠이 아니라 새로 생긴 일정 때문에 다시 짠 기록(일정 id) */
  ev?: string;
  /** 공부일 */
  date: ISODate;
  /** 그날 0시 기준 분. 전날 밤부터면 음수, 자정을 넘기면 1440 이상 */
  start: number;
  end: number;
  /** 기록할 때 이미 있던 내 일정(그 뒤에 생긴 일정과 구분) */
  events?: string[];
  /** 취소할 때 되돌릴 값(지난 날은 지움) */
  before?: { blocks: Block[] | null; moves: Record<string, number> | null; plan: Record<string, number[]> | null };
  /** 다른 날로 밀린 칸(kor·soc 등). 다음 날 같은 과목을 또 밀지 않으려고 남긴다 */
  pushed?: string[];
}

export interface DeviceInfo {
  /** 직접 붙인 이름 */
  name?: string;
  joinedAt: number;
  lastSeen: number;
  /** 다른 기기에서 연결을 끊은 시각 */
  kicked?: number;
  /** 그 기기가 실제로 끊긴 시각 */
  left?: number;
}

export type Term = '1-1' | '1-2' | '2-1' | '2-2' | '3-1' | '3-2';
/** 2022 개정 과목 종류: 공통·일반선택·진로선택·융합선택 */
export type SubjectKind = 'common' | 'general' | 'career' | 'fusion';
export type GradeGroup = 'kor' | 'math' | 'eng' | 'soc' | 'sci' | 'etc';
export interface SchoolGrade {
  id: string;
  term: Term;
  subject: string;
  group: GradeGroup;
  /** 과목 종류. 없으면 이름으로 짐작 */
  kind?: SubjectKind;
  credits: number;
  /** 석차등급(5등급제). 성취도만 나오는 과목은 없음 */
  grade?: number;
  achieve?: 'A' | 'B' | 'C' | 'D' | 'E';
}
export type MockSubject = 'kor' | 'math' | 'eng' | 'hist' | 'soc' | 'sci';
export interface MockScore {
  id: string;
  date: ISODate;
  name: string;
  scores: Partial<Record<MockSubject, { raw?: number; grade?: number; /** 백분위 */ pct?: number }>>;
}

/** 오늘 공부 마무리: 한 것 정리 · 바뀐 계획 · 평가 */
export interface DayReview {
  at: string;
  minutes: number;
  target: number;
  bySubject: Partial<Record<SubjectId, number>>;
  planned: number;
  done: number;
  /** 계획에 없던 강을 앞당겨 들은 수 */
  ahead: number;
  blocksDone: number;
  blocksTotal: number;
  /** 못 들어서 다른 날로 옮긴 강: 강좌 → [강 번호, 옮긴 날] */
  moved: { courseId: string; n: number; to: ISODate | null }[];
  /** 예상 완강일 변화 */
  finish: { courseId: string; before: string; after: string }[];
  /** 자동 평가 점수(0–100) */
  score: number;
  /** 스스로 평가 1–5 */
  self?: number;
  good?: string;
  bad?: string;
  tomorrow?: string;
}

/** 워드마스터: 앞 번호부터 하루에 뜻 n개·철자 n개, 못 끝낸 건 다음 날 그대로 */
export interface WordMaster {
  title: string;
  /** 번호 앞에 붙는 말(예: Day) */
  unit: string;
  from: number;
  to: number;
  perDay: number;
  /** 번호 → 끝낸 날 */
  done: { mean: Record<string, ISODate>; spell: Record<string, ISODate> };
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

/** 과목 색(타임라인·막대). 배경 위 대비 3:1 이상 */
export const SUBJECT_COLOR: Record<SubjectId, string> = {
  kor: '#d14343',
  math: '#0066cc',
  eng: '#1a8a5f',
  sci: '#b77400',
  soc: '#7a5cc7',
};
