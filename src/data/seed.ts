// 기준 데이터: 2026-12-21 11:50경 메가스터디·대성마이맥 로그인 화면 확인값 + 사용자 보고 진도.
// 앱 첫 실행 때 localStorage로 복사되고, 이후엔 앱에서 고친 값이 우선한다.
import type { Book, CalEvent, Course, Settings, Todo } from '../types';
import type { ISODate } from '../lib/date';

export const SEED_DATE: ISODate = '2026-12-21';

export const COURSES: Course[] = [
  // ───────── 국어 ─────────
  {
    id: 'ksr-origin', subject: 'kor', teacher: '김승리', stage: '입문',
    name: 'All Of KICE [Origin : 감각]', platform: 'mimac', totalLectures: 20, avgMinutes: 51, released: true,
    openDate: '2026-12-29', endDate: '2027-11-30', track: 'kor-ksr', order: 0, mode: 'fixed', bothUntil: '2027-01-05',
    lecMinutes: [29, 49, 50, 96, 67, 73, 74, 67, 44, 51, 43, 42, 69, 39, 80, 43, 59, 22, 22, 9],
    note: '1–8강 독서, 9–19강 문학, 20강 완강 인사. 1/4까지는 국어 시간마다, 1/5부터는 월·수·토. 밀리면 독서(1–8강)까지만.',
  },
  {
    id: 'ksr-frame-dokjak', subject: 'kor', teacher: '김승리', stage: '개념',
    name: 'All Of KICE [Frame : 독서와 작문]', platform: 'mimac', totalLectures: 24, released: true, perDay: 2,
    openDate: '2027-01-05',
    track: 'kor-ksr', order: 1, mode: 'spread', note: '1/5 개강. 교재는 12/31부터 출고.',
  },
  {
    id: 'ksr-frame-lit', subject: 'kor', teacher: '김승리', stage: '개념',
    name: 'All Of KICE [Frame : 문학]', platform: 'mimac', totalLectures: 24, released: true, perDay: 2,
    openDate: '2027-01-12',
    track: 'kor-ksr', order: 2, mode: 'spread', note: '1/12 개강. 독서와 작문을 끝내고 시작.',
  },
  { id: 'ksr-t1m', subject: 'kor', teacher: '김승리', stage: '3~4월', name: 'T.1.M · 결격사유', platform: 'mimac', totalLectures: null, released: false, upcoming: '2027년 3월·4월' },
  { id: 'ksr-ebs', subject: 'kor', teacher: '김승리', stage: 'EBS', name: 'KBS · EB-Schema', platform: 'mimac', totalLectures: null, released: false, upcoming: '수특 3월~, 수완 7월' },
  { id: 'ksr-mock', subject: 'kor', teacher: '김승리', stage: '실모', name: '김승리 실모 · 이감×김승리 실모 시즌1·2', platform: 'mimac', totalLectures: null, released: false, upcoming: '4월·8월' },
  {
    id: 'ydj-chongron', subject: 'kor', teacher: '유대종', stage: '개념',
    name: '2028 언어 총론', platform: 'mimac', totalLectures: 25, released: true, perDay: 2, endDate: '2027-11-30',
    track: 'kor-ydj', order: 1, mode: 'spread', after: 'ksr-origin', note: 'Origin 끝나고 시작. 본강은 1월에 올라올 예정. 화법·작문 총론은 아직 신청 목록에 없음.',
  },
  {
    id: 'runner', subject: 'kor', teacher: '강민철', stage: '월간지', name: '러너 (문학·독서)',
    platform: 'none', totalLectures: null, released: true, noLectures: true,
    note: '매월승리 대신 사용. 월·수·토 독서, 화·목·금 문학.',
  },
  {
    id: 'kmc-gangibon', subject: 'kor', teacher: '강민철', stage: '개념', name: '강기본 (남은 부분)',
    platform: 'mega', totalLectures: null, released: true, track: 'kor-ksr', order: 0, mode: 'fixed', skip: true,
    note: '안 듣기로 함(12/28). 대신 김승리 Origin.',
  },

  // ───────── 수학 (김기현) ─────────
  {
    id: 'kickoff-algebra', subject: 'math', teacher: '김기현', stage: '킥오프',
    name: '수능 KICK-OFF 대수', probLectures: [2, 4, 6, 8, 10, 13, 15, 17, 19, 21], platform: 'mega', totalLectures: 22, avgMinutes: 61, released: true,
    endDate: '2027-11-30', track: 'math', order: 1, mode: 'fixed', setMinutes: [120, 150], selective: '한 세트 = 개념 강(약 1시간) + 문풀 강(본책 문제 풀고 틀린 것만 해설, 약 1시간) → 2시간, 뒤쪽은 2시간 30분.', critical: 'all', note: 'OT 별도. 워크북 같이 풀기.',
  },
  {
    id: 'kickoff-calc1', subject: 'math', teacher: '김기현', stage: '킥오프',
    name: '수능 KICK-OFF 미적분Ⅰ', probLectures: [3, 5, 7, 9, 11, 13, 15, 17, 19], platform: 'mega', totalLectures: 19, avgMinutes: 57, released: true,
    endDate: '2027-11-30', track: 'math', order: 2, mode: 'fixed', setMinutes: [120, 150], selective: '한 세트 = 개념 강(약 1시간) + 문풀 강(본책 문제 풀고 틀린 것만 해설, 약 1시간) → 2시간, 뒤쪽은 2시간 30분.', critical: 'all',
  },
  {
    id: 'kickoff-stat', subject: 'math', teacher: '김기현', stage: '킥오프',
    name: '수능 KICK-OFF 확률과 통계', probLectures: [2, 4, 6, 8, 10, 12, 14, 16], platform: 'mega', totalLectures: 16, avgMinutes: 54, released: true,
    endDate: '2027-11-30', track: 'math', order: 3, mode: 'fixed', setMinutes: [120, 150], selective: '한 세트 = 개념 강(약 1시간) + 문풀 강(본책 문제 풀고 틀린 것만 해설, 약 1시간) → 2시간, 뒤쪽은 2시간 30분.', critical: 2, note: '1–2강 = 순열과 조합(3/24 범위).',
  },
  {
    id: 'idea-algebra', subject: 'math', teacher: '김기현', stage: 'IDEA',
    name: '2028 IDEA 대수 (현장ver.)', platform: 'mega', totalLectures: 18, avgMinutes: 60, released: true,
    openDate: '2027-01-04', track: 'math', order: 4, mode: 'fixed', critical: 'all',
  },
  {
    id: 'idea-calc1', subject: 'math', teacher: '김기현', stage: 'IDEA',
    name: '2028 IDEA 미적분Ⅰ (현장ver.)', platform: 'mega', totalLectures: 24, avgMinutes: 60, released: true,
    openDate: '2027-01-06', track: 'math', order: 5, mode: 'fixed', critical: 'all',
  },
  {
    id: 'idea-stat', subject: 'math', teacher: '김기현', stage: 'IDEA',
    name: '2028 IDEA 확률과 통계', platform: 'mega', totalLectures: 29, avgMinutes: 60, released: true,
    openDate: '2026-12-22', track: 'math', order: 6, mode: 'fixed', critical: 'setting',
    note: '순열과 조합 범위는 3/24 전 완료(끝 강 번호는 설정에서 조정).',
  },
  // 워크북·실모: 본강 한 단계 뒤에서 따라감
  //   킥오프 대수 → 킥오프 미적 + 워크북 대수 → 킥오프 확통 + 워크북 미적 → 워크북 확통 + IDEA 대수
  //   → IDEA 미적 + 전체범위 실모 → IDEA 확통 → 3모
  { id: 'kickoff-wb-algebra', subject: 'math', teacher: '김기현', stage: '워크북', name: '수능 KICK-OFF 워크북 대수', platform: 'none', totalLectures: 11, released: true, track: 'mathwb', order: 1, mode: 'fixed', after: 'kickoff-algebra', unit: '단원',
    labels: ['지수 p.3–7', '로그 p.8–13', '지수함수 p.14–22', '로그함수 p.23–32', '삼각함수 p.33–38', '삼각함수의 그래프 p.39–53', '삼각함수의 활용 p.54–59', '등차수열 p.60–68', '등비수열 p.69–75', '수열의 합 p.76–83', '수학적 귀납법 p.84–'],
    note: '소단원 11개(약 90쪽) · 본강 세트 하나 = 워크북 소단원 하나. 차례 사진 확인(12/21).' },
  { id: 'kickoff-wb-calc1', subject: 'math', teacher: '김기현', stage: '워크북', name: '수능 KICK-OFF 워크북 미적분Ⅰ', platform: 'none', totalLectures: 9, released: true, track: 'mathwb', order: 2, mode: 'fixed', after: 'kickoff-calc1', unit: '단원', labels: ['함수의 극한 p.3–13', '함수의 연속 p.14–17', '미분계수와 도함수 p.18–25', '도함수의 활용(1) p.26–31', '도함수의 활용(2) p.32–39', '도함수의 활용(3) p.40–44', '부정적분 p.45–49', '정적분 p.50–61', '정적분의 활용 p.62–'], note: '소단원 9개 · 본강 세트 하나 = 워크북 소단원 하나. 차례 사진 확인(12/21).' },
  { id: 'kickoff-wb-stat', subject: 'math', teacher: '김기현', stage: '워크북', name: '수능 KICK-OFF 워크북 확률과 통계', platform: 'none', totalLectures: 8, released: true, track: 'mathwb', order: 3, mode: 'fixed', after: 'kickoff-stat', unit: '단원', labels: ['순열과 조합(RE) p.3–9', '여러 가지 순열 p.10–15', '중복조합과 이항정리 p.16–23', '확률의 개념과 활용 p.24–30', '조건부확률 p.31–37', '이산확률변수 p.38–44', '연속확률변수 p.45–49', '통계적 추정 p.50–'], note: '소단원 8개 · 본강 세트 하나 = 워크북 소단원 하나. 차례 사진 확인(12/21).' },
  { id: 'math-mock', subject: 'math', teacher: '', stage: '실모', name: '수학 전체범위 실모', platform: 'none', totalLectures: 4, released: true, track: 'mathwb', order: 4, mode: 'fixed', after: 'kickoff-wb-stat', until: 'idea-calc1', weekdays: [3, 6], perDay: 1, unit: '회', note: 'IDEA 미적 기간 수·토. 회 수는 강 수 칸에서 바꾸기.' },
  { id: 'kgsj4-algebra', subject: 'math', teacher: '김기현', stage: '기출', name: '2028 기출생각집 4점 대수', platform: 'mega', totalLectures: null, released: true, endDate: '2027-11-30', openDate: '2027-03-02', track: 'math', order: 7, mode: 'fixed', note: '3월부터 기출 시작.' },
  { id: 'kgsj4-calc1', subject: 'math', teacher: '김기현', stage: '기출', name: '2028 기출생각집 4점 미적분Ⅰ', platform: 'mega', totalLectures: null, released: true, endDate: '2027-11-30', openDate: '2027-03-02', track: 'math', order: 8, mode: 'fixed' },
  { id: 'kgsj4-stat', subject: 'math', teacher: '김기현', stage: '기출', name: '2028 기출생각집 4점 확률과 통계', platform: 'mega', totalLectures: null, released: true, endDate: '2027-11-30', openDate: '2027-03-02', track: 'math', order: 9, mode: 'fixed' },
  { id: 'neuron', subject: 'math', teacher: '현우진', name: '뉴런 3과목', platform: 'mega', totalLectures: null, released: true, hidden: true, note: '계획에 없음' },

  // ───────── 통합과학 ─────────
  {
    id: 'jnb-master', subject: 'sci', teacher: '정훈구&백호', stage: '개념',
    name: '2028 J&B 마스터 개념완성', probLectures: [3, 6, 10, 13, 16, 19, 22, 26, 30, 34, 37, 40, 42, 45, 48, 51, 55, 60, 62, 64, 66, 70, 72, 75, 77, 79], platform: 'mega', totalLectures: 80, avgMinutes: 50, released: true,
    endDate: '2027-11-30', track: 'sci', order: 1, mode: 'fixed', selective: '[문제편] 해설 강은 문제 풀고 틀린 것만 해설 시청.', note: '문제편은 풀고, 해설 강은 골라 보기. OT 별도.',
  },
  {
    id: 'crossout', subject: 'sci', teacher: '정석준', stage: '심화개념',
    name: 'CROSS OUT', platform: 'mimac', totalLectures: 39, released: true,
    endDate: '2027-11-30', track: 'sci', order: 2, mode: 'fixed',
    note: '제작중. J&B 끝나고 시작, 학기 중까지 이어가도 됨. 별도 문제편 없음.',
  },
  {
    id: 'seasonzero', subject: 'sci', teacher: '정석준', name: 'SEASON ZERO', platform: 'mimac',
    totalLectures: 15, released: true, skip: true, endDate: '2027-11-30', note: '안 듣기로 결정 (대성에 신청만 돼 있음).',
  },
  { id: 'bkb-150', subject: 'sci', teacher: '배기범', name: '150제', platform: 'mega', totalLectures: null, released: true, hidden: true, note: '계획에 없음' },

  // ───────── 통합사회 ─────────
  {
    id: 'ajg-start', subject: 'soc', teacher: '어준규&이기상', stage: '입문',
    name: '2028 이것이 시작이다 (쇼츠 기출25)', platform: 'mega', totalLectures: null, released: true,
    endDate: '2027-11-30', note: '강 수를 입력하면 강 번호 체크 가능.',
  },
  {
    id: 'ajg-real-concept', subject: 'soc', teacher: '어준규&이기상', stage: '개념',
    name: '2028 이것이 진짜 개념이다', platform: 'mega', totalLectures: 36, avgMinutes: 60, released: true,
    openDate: '2026-12-30', track: 'soc', order: 1, mode: 'spread',
    note: '12/30 개강, 매주 6강씩 올라옴.',
  },
];

/** 사용자 보고 진도(강 번호 기준) */
export const INITIAL_DONE: Record<string, number> = {
  'jnb-master': 23,
  'kickoff-algebra': 2,
};

export const INITIAL_SITE_PERCENT: Record<string, number> = {
  'jnb-master': 24,
  'kickoff-algebra': 3,
  'kickoff-calc1': 10,
  'ajg-start': 7,
};

export const EXAMS: { date: ISODate; name: string; key?: boolean }[] = [
  { date: '2027-03-24', name: '3월 학평', key: true },
  { date: '2027-05-11', name: '5월 학평' },
  { date: '2027-06-03', name: '6월 모평(예정)' },
  { date: '2027-07-08', name: '7월 학평' },
  { date: '2027-08-25', name: '9월 모평(예정)' },
  { date: '2027-10-19', name: '10월 학평' },
  { date: '2027-11-18', name: '2028 수능', key: true },
];

export const EXAM_RANGE_0324 = [
  { subject: '국어', range: '전 범위' },
  { subject: '수학', range: '대수·미적분Ⅰ 전 범위 + 확률과 통계 Ⅰ. 경우의 수 – 1. 순열과 조합 [12확통01-02]' },
  { subject: '영어', range: '영어Ⅰ·Ⅱ' },
  { subject: '한국사', range: '출제' },
  { subject: '통합사회', range: '1·2 전 범위' },
  { subject: '통합과학', range: '범위 확인 필요' },
];

export const SCHOOL_EVENTS: { from: ISODate; to: ISODate; label: string }[] = [
  { from: '2026-12-22', to: '2026-12-29', label: '등교 (방학 전)' },
  { from: '2026-12-24', to: '2026-12-24', label: '학교 축제' },
  { from: '2026-12-29', to: '2026-12-29', label: '방학식' },
  { from: '2026-12-30', to: '2027-02-02', label: '겨울방학' },
  { from: '2027-02-03', to: '2027-02-05', label: '등교' },
  { from: '2027-02-06', to: '2027-02-09', label: '설 연휴 · 대체공휴일' },
  { from: '2027-02-06', to: '2027-02-28', label: '봄방학' },
  { from: '2027-03-02', to: '2027-03-02', label: '개학' },
];

export const BOOKS: Book[] = [
  { id: 'kickoff', name: '킥오프 대수·미적Ⅰ·확통', price: '–', status: 'owned' },
  { id: 'runner', name: '러너', price: '–', status: 'owned' },
  { id: 'jnb', name: 'J&B 개념완성 (본교재+문제편)', price: '52,000', status: 'owned' },
  { id: 'origin', name: '김승리 Origin : 감각', price: '18,000', status: 'none', note: '12/29 1강부터 필요' },
  { id: 'ydj', name: '유대종 총론 교재패키지 (언어·화법·작문 총론 + 휴대종, 4권)', price: '46,800', status: 'ordered', note: '12/21 구매' },
  { id: 'crossout', name: 'CROSS OUT 교재 (통과1·2)', price: '49,000', status: 'ordered', note: '12/21 구매 · 입고 12/30, 1/15' },
  { id: 'idea-alg', name: 'IDEA 대수', price: '26,000', status: 'cart', note: '메가 장바구니(미결제)' },
  { id: 'idea-calc', name: 'IDEA 미적분Ⅰ', price: '27,000', status: 'cart', note: '메가 장바구니(미결제)' },
  { id: 'idea-stat', name: 'IDEA 확률과 통계', price: '26,000', status: 'none', note: '12/24 입고' },
  { id: 'jnb800', name: 'J&B 실전 800제', price: '43,000', status: 'cart', note: '메가 장바구니(미결제) · 일요일 실모용' },
  { id: 'vic', name: '김승리 THE VIC EDITION 교재패스', price: '405,500', status: 'deciding', note: '정가 522,000 · ~12/31 25% 할인 · 1년 김승리 유지면 구매' },
  { id: 'ajg-book', name: '어준규&이기상 진짜 개념이다 교재 2권', price: '미정', status: 'none', note: '가격 나오면 구매' },
  { id: 'idea-wb', name: 'IDEA 워크북', price: '각 11,000', status: 'optional' },
];

export const TODOS: Todo[] = [
  { id: 'mega-repass', text: '메가 고3 패스로 킥오프 3과목·J&B 재신청', due: '2027-01-01', done: true, detail: '고2 패스라 12/31에 끝남. 1/1 이후 재신청, 안 되면 고객센터 1599-1010.' },
  { id: 'vic-pass', text: '김승리 교재패스 구매 결정', due: '2026-12-31', done: false, detail: '25% 할인은 12/31까지 (405,500원).' },
  { id: 'origin-book', text: 'Origin 감각 교재 확인 (없으면 주문)', due: '2026-12-29', done: false, detail: '대성마이맥 18,000원. 12/29부터 1강 시작.' },
  { id: 'frame-book', text: 'Frame 독작·문학 교재 신청', due: '2027-01-04', done: false, detail: '12/31부터 출고. 교재패스를 샀으면 교재 신청을 따로 해야 받아요. 패키지 10% 할인은 1/4까지.' },
  { id: 'idea-stat-book', text: 'IDEA 확통 교재 장바구니에 담기', due: '2026-12-24', done: false, detail: '12/24 입고.' },
  { id: 'cart-pay', text: '메가 장바구니 결제 (IDEA 대수·미적Ⅰ, J&B 800제)', due: '2027-01-03', done: false, detail: 'IDEA 대수 1/4 개강 전.' },
  { id: 'ajg-count', text: '진짜 개념이다 강 수 확인 후 앱에 입력', due: '2026-12-30', done: true, detail: '12/30 개강.' },
  { id: 'frame-dokjak-count', text: 'Frame 독서와 작문 개강 — 강 수 확인 후 앱에 입력', due: '2027-01-05', done: true, detail: '1/5 개강(김승리 국어연구실 조교 답변). 강 수를 넣으면 계획에 들어가요.' },
  { id: 'frame-lit-count', text: 'Frame 문학 개강 — 강 수 확인 후 앱에 입력', due: '2027-01-12', done: true, detail: '1/12 개강(김승리 국어연구실 조교 답변).' },
  { id: 'release-check', text: '김승리 Frame · 유대종 총론 강의 출시 확인', done: true, detail: '출시되면 커리큘럼에서 강 수 입력 → 재배치.' },
  { id: 'sci-range', text: '3/24 학평 통합과학 출제 범위 확인', due: '2027-03-01', done: false },
];

export const DEFAULT_SETTINGS: Settings = {
  startTime: '08:30',
  lunchStart: '12:00',
  dinnerStart: '17:00',
  mealMinutes: 100,
  speed: 1.5,
  mathSetsPerDay: 1,
  sciPerDay: 2,
  sundayCatchup: 3,
  ideaStatPermUpTo: 11,
  dailyTargetHours: 10,
  idlePauseSec: 30,
  longSessionWarnHours: 9,
  theme: 'system',
  spreadTarget: '2027-02-28',
};

export const PERIOD = {
  start: '2026-12-21' as ISODate,
  vacationStart: '2026-12-30' as ISODate,
  springEnd: '2027-02-28' as ISODate,
  examDay: '2027-03-24' as ISODate,
  planEnd: '2027-03-23' as ISODate,
};

/** 1주차 방과후(하루 2교시, 월~금). 3·4교시 11:00–12:50에 오가는 시간 30분씩을 더한 값. 앱에서 시각을 고칠 수 있다 */
export const AFTERSCHOOL: CalEvent[] = ['04', '05', '06', '07', '08'].map((n) => ({
  id: `afterschool-01${n}`, series: 'afterschool-w1', date: `2027-01-${n}`, start: '10:30', end: '13:20',
  title: '방과후 배구', calendar: '학교', busy: true, flow: true, source: 'manual', note: '오가는 시간 포함',
}));

export const WEEKS: { id: string; label: string; from: ISODate; to: ISODate; note?: string }[] = [
  { id: 'W0', label: '방학 전 주', from: '2026-12-21', to: '2026-12-27', note: '방학 전 · 강기본 잔여' },
  { id: 'W1', label: '방학 1주차', from: '2026-12-28', to: '2027-01-03', note: '12/30 방학 · 통사 개강' },
  { id: 'W2', label: '방학 2주차', from: '2027-01-04', to: '2027-01-10' },
  { id: 'W3', label: '방학 3주차', from: '2027-01-11', to: '2027-01-17' },
  { id: 'W4', label: '방학 4주차', from: '2027-01-18', to: '2027-01-24' },
  { id: 'W5', label: '방학 5주차', from: '2027-01-25', to: '2027-01-31' },
  { id: 'W6', label: '방학 6주차', from: '2027-02-01', to: '2027-02-07', note: '2/3–8 신규 진도 없음' },
  { id: 'W7', label: '봄방학 1주차', from: '2027-02-08', to: '2027-02-14' },
  { id: 'W8', label: '봄방학 2주차', from: '2027-02-15', to: '2027-02-21' },
  { id: 'W9', label: '봄방학 3주차', from: '2027-02-22', to: '2027-02-28' },
  { id: 'M3', label: '3월 학평 전', from: '2027-03-01', to: '2027-03-24', note: '3/24 학평' },
];
