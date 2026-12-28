// 20개 대학의 2028학년도 자연계열 반영 방법(공개된 입학전형 시행계획만 옮김. 개인 성적은 넣지 않는다)
// 수시 = 학생부교과 전형의 교과 성적, 정시 = 수능 영역 비율. 모집요강(2027년 발표)에서 바뀔 수 있다.
import type { GradeGroup, SubjectKind } from '../types';

/** 과목 하나에서 무엇을 보는가.
 *  rank 석차등급 / ach 성취도 / best 둘 중 좋은 쪽 / mix 석차 80%+성취도 20%
 *  bestIfRank 석차등급이 있는 과목만, 둘 중 좋은 쪽
 *  rankOrAch 석차등급, 없으면 성취도 / bestSci·mixSci 사회·과학에만 best 또는 성취도 100% 적용 */
export type By = 'rank' | 'ach' | 'best' | 'bestIfRank' | 'mix' | 'rankOrAch' | 'bestSci' | 'mixSci';
export type Five = [number, number, number, number, number];
export interface SusiPart {
  label: string;
  kinds: Partial<Record<SubjectKind, By>>;
  /** 교과 점수에서 차지하는 비중(%). 0 = 반영은 되지만 비율이 공개되지 않았거나 따로 계산 */
  weight: number;
  /** 좋은 과목부터 n개만 */
  pick?: number;
  /** 이 종류는 좋은 과목부터 n개만 */
  cap?: { kind: SubjectKind; n: number };
  /** 묶음마다 낮은 과목 n개를 뺀다 */
  drop?: { groups: GradeGroup[]; n: number }[];
  /** 교과별 비율 */
  groupW?: Partial<Record<GradeGroup, number>>;
  /** 성취도 A–E를 몇 등급으로 보나(기본 1–5) */
  achAs?: Five;
  /** 1–5등급 점수표(공개된 대학만) */
  table?: Five;
  /** 성취도 점수표가 따로 있을 때 */
  achTable?: Five;
  /** mix에서 석차 쪽 비중(기본 0.8) */
  mixW?: number;
}
/** 학생부 교과 점수 계산에 필요한 규칙(수시·정시 공용) */
export interface RecordRule {
  /** 반영 교과. all = 전 교과(체육·예술처럼 등급 없는 기타 교과는 뺌) */
  scope: GradeGroup[] | 'all';
  /** 사회를 빼더라도 한국사는 넣는 대학 */
  hist?: boolean;
  parts: SusiPart[];
  /** 평균 등급 → 점수 구간표(교과별 비율이 있으면 교과마다) */
  bands?: [number, number][];
  /** 서강대: (5 − 평균) × 200 + 성취도 점수 */
  formula?: 'sogang';
  /** 점수 만점 */
  max?: number;
}
export interface SusiRule extends RecordRule {
  track: string;
  /** 전형 요소 */
  mix: string;
  note?: string;
  page: number;
  /** 수능 최저. five = 사탐·과탐을 따로 셈, each = n개 영역이 각각 이 등급 이내 */
  min: { n: number; sum?: number; each?: number; five?: boolean; withHist?: boolean; hist?: number; note?: string } | null;
}
export interface JungsiRule {
  track: string;
  group: string;
  /** 국·수·영·사·과 비율(%). tam=one 은 사·과 중 좋은 쪽 하나, half 평균, best73·best64 좋은 쪽 70%·60%, [사,과] 는 각각 비율 */
  types: { name?: string; kor: number; math: number; eng?: number; tam: number; how: 'one' | 'half' | 'best73' | 'best64' | [number, number] }[];
  /** 잘 본 순서로 비율을 줌 */
  order?: { of: ('kor' | 'math' | 'eng' | 'tam')[]; w: number[] };
  /** 두 과목 중 잘 본 쪽에 큰 비율 */
  swap?: ['kor' | 'math', 'math' | 'tam'];
  /** 영어 1–9등급 점수(또는 감점) */
  eng?: number[];
  engMinus?: boolean;
  hist: string;
  notes: string[];
  page: number | null;
  /** 2026학년도 최종등록자 70%컷: 국·수·탐 평균 백분위 */
  cuts: { unit: string; group: string; cut: number }[];
}
export interface Univ { id: string; name: string; susi: SusiRule; jungsi: JungsiRule }

/** 정시인데 수능 말고 내신·학생부도 들어가는 전형 */
export interface MixedUniv {
  id: string;
  name: string;
  /** 시행계획 파일 이름(캠퍼스 구분이 붙는 대학만) */
  file?: string;
  /** 수능·학생부 비중(%) */
  csat: number;
  rec: number;
  /** 출결 등 나머지 */
  extra?: string;
  /** 정량(점수로 계산) / 정성(사람이 평가) */
  how: 'score' | 'review';
  /** 정량: 교과 점수 규칙 */
  record?: RecordRule;
  /** 정성: 무엇을 보나 */
  looks?: string;
  recNote?: string;
  /** 지원 조건 */
  need?: string;
  /** 수능 점수 단위. 표준점수는 백분위 1점의 값이 작다 */
  scale: 'pct' | 'std';
  /** 합격선이 다른 전형 것일 때 */
  cutNote?: string;
  /** 정시인데 수능 점수 대신 최저만 보는 전형 */
  min?: SusiRule['min'];
  jungsi: JungsiRule;
}

const CORE: GradeGroup[] = ['kor', 'math', 'eng', 'soc', 'sci'];
const SCI: GradeGroup[] = ['kor', 'math', 'eng', 'sci'];
const RANK4 = { common: 'rank', general: 'rank', career: 'rank', fusion: 'rank' } as const;
export const planUrl = (u: { name: string; file?: string }) => {
  const f = encodeURIComponent(u.file ?? u.name);
  return `https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/${f}/${f}_${encodeURIComponent('2028학년도_대학입학전형계획.pdf')}`;
};

export const UNIVS: Univ[] = [
  {
    id: 'inha', name: '인하대학교',
    susi: {
      track: '지역균형', mix: '교과 90 + 출결 5 + 봉사 5', scope: CORE, page: 34,
      parts: [
        { label: '공통·일반선택 전 과목', kinds: { common: 'rank', general: 'rank' }, weight: 100 },
        { label: '진로·융합선택 상위 3과목', kinds: { career: 'ach', fusion: 'ach' }, weight: 0, pick: 3 },
      ],
      note: '진로·융합은 성취도로 좋은 3과목만 봐요. 점수로 바꾸는 표는 모집요강에서 나와요.',
      min: { n: 2, sum: 6 },
    },
    jungsi: {
      track: '수능(일반)', group: '가·나·다', types: [{ kor: 25, math: 35, eng: 10, tam: 30, how: 'half' }],
      eng: [100, 98, 96, 90, 80, 60, 40, 20, 0], hist: '4등급까지 만점, 5등급 −1', notes: [], page: 34,
      cuts: [{ unit: '생명공학과', group: '나', cut: 85 }, { unit: '생명과학과', group: '다', cut: 83 }, { unit: '첨단바이오의약학과', group: '나', cut: 89 }],
    },
  },
  {
    id: 'skku', name: '성균관대학교',
    susi: {
      track: '추천인재', mix: '교과 정량 70 + 정성평가 30', scope: 'all', page: 21, max: 1000,
      parts: [
        { label: '공통과목', kinds: { common: 'rank' }, weight: 50, table: [1000, 950, 880, 750, 600] },
        { label: '선택과목', kinds: { general: 'rank', career: 'rank', fusion: 'rank' }, weight: 50, table: [1000, 970, 900, 800, 650] },
      ],
      min: { n: 3, sum: 7, five: true, note: '자연과학계열 기준. 공학 일부 학과는 3개 합 6이에요.' },
    },
    jungsi: {
      track: '수능 일반형', group: '가', types: [{ kor: 15, math: 40, eng: 15, tam: 30, how: 'best73' }], swap: ['math', 'tam'],
      hist: '4등급까지 만점, 5등급 −1', notes: ['수학과 탐구 중 잘 본 쪽을 40%로 봐요.', '영어 점수표는 공개 전이에요.'], page: 35, cuts: [],
    },
  },
  {
    id: 'korea', name: '고려대학교',
    susi: {
      track: '학교추천', mix: '교과 80 + 서류 20', scope: 'all', page: 10, max: 100,
      parts: [{ label: '전 교과 전 과목', kinds: { common: 'rankOrAch', general: 'rankOrAch', career: 'rankOrAch', fusion: 'rankOrAch' }, weight: 100, table: [100, 95, 83, 67, 55] }],
      note: '석차등급이 없는 과목은 성취도로 넣어요.', min: null,
    },
    jungsi: {
      track: '수능 일반전형', group: '가', types: [{ kor: 200, math: 240, tam: 200, how: 'half' }],
      eng: [0, 1, 3, 6, 12, 15, 18, 21, 24], engMinus: true, hist: '4등급까지 만점, 5등급 −0.2', notes: [], page: 27,
      cuts: [{ unit: '생명과학부', group: '가', cut: 94 }, { unit: '생명공학부', group: '가', cut: 94 }, { unit: '바이오의공학부', group: '가', cut: 95 }, { unit: '화공생명공학과', group: '가', cut: 95 }],
    },
  },
  {
    id: 'sogang', name: '서강대학교',
    susi: {
      track: '지역균형', mix: '석차등급 80 + 성취도 10 + 출결 10', scope: 'all', page: 28, max: 900, formula: 'sogang',
      parts: [
        { label: '석차등급 전 과목', kinds: RANK4, weight: 100 },
        { label: '성취도 전 과목', kinds: { common: 'ach', general: 'ach', career: 'ach', fusion: 'ach' }, weight: 0, table: [100, 90, 70, 40, 0] },
      ],
      note: '체육·예술을 뺀 전 과목을 석차등급과 성취도로 한 번씩 계산해요.',
      min: { n: 3, each: 3, hist: 4 },
    },
    jungsi: {
      track: '수능(일반)', group: '나·다', types: [{ name: 'A', kor: 40, math: 46.7, tam: 13.3, how: 'half' }, { name: 'B', kor: 46.7, math: 40, tam: 13.3, how: 'half' }],
      eng: [50, 49.5, 48.5, 47, 45, 42.5, 39.5, 36, 32], hist: '4등급까지 50점, 5등급 49.5점', notes: ['영어는 비율이 아니라 따로 더하는 점수예요.'], page: 32,
      cuts: [{ unit: '생명과학과', group: '나', cut: 89 }, { unit: '화학과', group: '나', cut: 92 }, { unit: '화공생명공학과', group: '나', cut: 94 }],
    },
  },
  {
    id: 'cau', name: '중앙대학교',
    susi: {
      track: '지역균형', mix: '교과 90 + 출결 10', scope: 'all', page: 48,
      parts: [{ label: '석차등급 있는 전 과목', kinds: RANK4, weight: 100 }],
      note: '점수표는 모집요강에서 나와요.', min: { n: 3, sum: 7, five: true, hist: 4, note: '서울캠퍼스 기준이에요.' },
    },
    jungsi: {
      track: '수능(수능89)', group: '가·나·다', types: [{ name: 'A', kor: 30, math: 40, eng: 10, tam: 20, how: [5, 15] }, { name: 'B', kor: 25, math: 35, eng: 10, tam: 30, how: [10, 20] }],
      hist: '4등급까지 만점, 5등급 −0.4', notes: ['수능 89%에 출결 11%가 들어가요.', '영어 점수표는 모집요강에서 나와요.'], page: 31,
      cuts: [{ unit: '생명과학과', group: '가', cut: 91 }, { unit: '화학공학과', group: '가', cut: 93 }, { unit: '시스템생명공학과(다빈치)', group: '가', cut: 78 }],
    },
  },
  {
    id: 'khu', name: '경희대학교',
    susi: {
      track: '지역균형', mix: '교과·출결·봉사 70 + 교과종합평가 30', scope: SCI, hist: true, page: 55,
      parts: [{ label: '국·수·영·과·한국사 전 과목', kinds: { common: 'rank', general: 'rank', career: 'bestSci', fusion: 'rank' }, weight: 100 }],
      note: '사회·과학 진로선택은 석차등급과 성취도 중 좋은 쪽으로 넣어요. 점수표는 모집요강에서 나와요.',
      min: { n: 2, sum: 5, hist: 5 },
    },
    jungsi: {
      track: '수능위주 일반', group: '가·나', types: [{ kor: 30, math: 40, tam: 30, how: [10, 20] }],
      eng: [0, 0, 2, 4, 8, 12, 18, 24, 30], engMinus: true, hist: '4등급까지 만점, 5등급 −2', notes: ['영어는 2등급까지 감점이 없어요.'], page: 62,
      cuts: [{ unit: '생물학과(서울)', group: '가', cut: 90 }, { unit: '유전생명공학과(국제)', group: '나', cut: 91 }, { unit: '식품생명공학과(국제)', group: '나', cut: 93 }],
    },
  },
  {
    id: 'konkuk', name: '건국대학교',
    susi: {
      track: 'KU지역균형', mix: '교과 정량 70 + 정성평가 30', scope: CORE, page: 44,
      parts: [{ label: '공통·일반·진로 중 상위 20과목', kinds: { common: 'rank', general: 'rank', career: 'rank' }, weight: 100, pick: 20 }],
      note: '성취도는 안 봐요. 점수표는 모집요강에서 나와요.', min: { n: 3, sum: 8, withHist: true },
    },
    jungsi: {
      track: '수능(KU일반)', group: '가·나·다', types: [{ name: '언어중심', kor: 45, math: 35, eng: 10, tam: 10, how: 'one' }, { name: '수리중심', kor: 35, math: 45, eng: 10, tam: 10, how: 'one' }],
      eng: [200, 197, 194, 190, 185, 180, 170, 160, 150], hist: '4등급까지 만점, 5등급 −1', notes: [], page: 49,
      cuts: [{ unit: '생명과학특성학과', group: '나', cut: 90 }, { unit: '첨단바이오공학부', group: '나', cut: 92 }, { unit: '융합생명공학과', group: '다', cut: 91 }],
    },
  },
  {
    id: 'hufs', name: '한국외국어대학교',
    susi: {
      track: '학교장추천', mix: '교과 70 + 교과종합평가 30', scope: CORE, page: 19,
      parts: [{ label: '국·수·영·사·과 전 과목', kinds: RANK4, weight: 100 }],
      note: '점수표는 모집요강에서 나와요.', min: { n: 2, sum: 6, note: '글로벌캠퍼스 자연과학·공과·바이오메디컬 기준이에요.' },
    },
    jungsi: {
      track: '수능(일반) 글로벌캠퍼스', group: '가·나·다', types: [{ name: 'A', kor: 30, math: 20, eng: 20, tam: 30, how: 'one' }, { name: 'B', kor: 20, math: 30, eng: 20, tam: 30, how: 'one' }],
      eng: [200, 198, 194, 188, 180, 170, 150, 120, 0], hist: '등급에 따라 조금씩 감점', notes: [], page: 16, cuts: [],
    },
  },
  {
    id: 'sejong', name: '세종대학교',
    susi: {
      track: '지역균형', mix: '교과 100', scope: SCI, page: 16,
      parts: [
        { label: '공통·일반선택', kinds: { common: 'rank', general: 'rank' }, weight: 80, groupW: { kor: 15, math: 35, eng: 25, sci: 25 } },
        { label: '진로선택', kinds: { career: 'best' }, weight: 20 },
      ],
      note: '진로선택은 석차등급과 성취도 중 좋은 쪽으로 넣어요.', min: { n: 2, sum: 5 },
    },
    jungsi: {
      track: '일반학생(수능형)', group: '가·나·다', types: [{ kor: 20, math: 40, eng: 15, tam: 25, how: [10, 15] }],
      eng: [200, 198, 196, 194, 170, 150, 120, 100, 0], hist: '3등급까지 만점, 4등급 −0.2', notes: [], page: 23,
      cuts: [{ unit: '자연생명계열', group: '나', cut: 83 }, { unit: '스마트생명산업융합학과', group: '가', cut: 84.67 }],
    },
  },
  {
    id: 'kau', name: '한국항공대학교',
    susi: {
      track: '교과성적우수자', mix: '교과 100', scope: SCI, page: 7, max: 100,
      parts: [{ label: '국·영·수·과 전 과목', kinds: { common: 'rank', general: 'rank', career: 'bestSci', fusion: 'rank' }, weight: 100, groupW: { kor: 20, eng: 20, math: 30, sci: 30 }, table: [100, 98, 96, 94, 80] }],
      note: '공과대학 기준. 과학 진로선택은 석차등급과 성취도 중 좋은 쪽으로 넣어요.', min: { n: 2, sum: 6 },
    },
    jungsi: {
      track: '정시 일반학생', group: '가', types: [{ kor: 20, math: 35, eng: 20, tam: 25, how: 'one' }],
      eng: [136, 134, 132, 127, 122, 117, 112, 107, 102], hist: '10점 만점 가산', notes: ['통합과학을 쓰면 5%를 더 줘요. 아래 계산에는 넣지 않았어요.'], page: 15, cuts: [],
    },
  },
  {
    id: 'ssu', name: '숭실대학교',
    susi: {
      track: '교과우수자', mix: '교과 90 + 정성평가 10', scope: SCI, page: 38,
      parts: [
        { label: '공통·일반선택', kinds: { common: 'rank', general: 'rank' }, weight: 80, groupW: { kor: 15, math: 35, eng: 25, sci: 25 } },
        { label: '진로선택', kinds: { career: 'ach' }, weight: 20, achAs: [1, 1, 2, 2, 3] },
      ],
      note: '진로선택은 성취도 A·B를 1등급, C·D를 2등급, E를 3등급으로 봐요.', min: { n: 2, sum: 6 },
    },
    jungsi: {
      track: '수능(일반)', group: '가·나·다', types: [{ kor: 25, math: 35, eng: 15, tam: 25, how: [10, 15] }],
      eng: [150, 150, 148, 145, 120, 108, 90, 54, 0], hist: '4등급까지 만점, 5등급 −2', notes: ['영어는 2등급까지 만점이에요.'], page: 40, cuts: [],
    },
  },
  {
    id: 'kookmin', name: '국민대학교',
    susi: {
      track: '교과우수자(학교장추천)', mix: '교과 100', scope: SCI, page: 49, max: 100,
      parts: [
        { label: '공통·일반선택', kinds: { common: 'rank', general: 'rank' }, weight: 85, table: [100, 97, 90, 70, 0] },
        { label: '진로선택', kinds: { career: 'rank' }, weight: 15, table: [100, 97, 90, 70, 0] },
      ],
      min: { n: 2, sum: 6 },
    },
    jungsi: {
      track: '일반학생(자연계)', group: '가·다', types: [{ kor: 30, math: 40, eng: 10, tam: 20, how: 'one' }],
      eng: [100, 98, 95, 90, 85, 80, 75, 70, 0], hist: '4등급까지 만점, 5등급부터 0.2씩 감점', notes: [], page: 38,
      cuts: [{ unit: '융합바이오공학과', group: '가', cut: 86 }],
    },
  },
  {
    id: 'kw', name: '광운대학교',
    susi: {
      track: '지역균형', mix: '교과 90 + 출결 10', scope: CORE, page: 17,
      parts: [{ label: '국·영·수·사·과 전 과목', kinds: { common: 'rank', general: 'rank', career: 'ach' }, weight: 100 }],
      note: '진로선택은 성취도로 봐요. 등급으로 바꾸는 표가 아직 없어 A를 1등급, B를 2등급으로 가정했어요.',
      min: { n: 2, sum: 6, note: '자율전공학부 기준이에요. 다른 학과는 모집요강을 확인하세요.' },
    },
    jungsi: {
      track: '수능(일반학생)', group: '가·나·다', types: [{ kor: 20, math: 40, eng: 20, tam: 20, how: [5, 15] }],
      eng: [150, 148, 145, 140, 132, 120, 108, 96, 0], hist: '시행계획에 점수가 없어요', notes: [], page: 4,
      cuts: [{ unit: '전자바이오물리학과', group: '가', cut: 83 }, { unit: '화학과', group: '가', cut: 81 }],
    },
  },
  {
    id: 'mju', name: '명지대학교',
    susi: {
      track: '학교장추천', mix: '교과 100', scope: SCI, page: 37, max: 100,
      parts: [{ label: '국·수·영·과 전 과목', kinds: { common: 'rankOrAch', general: 'rankOrAch', career: 'rankOrAch', fusion: 'rankOrAch' }, weight: 100, table: [100, 96, 89, 68, 0] }],
      note: '석차등급이 없으면 성취도로 넣어요. 이수 학점 가산점(학점 합 × 0.05)은 계산에서 뺐어요.',
      min: { n: 2, sum: 7, note: '화학·생명과학대학 기준이에요.' },
    },
    jungsi: {
      track: '수능(일반)', group: '학과별', types: [{ kor: 25, math: 35, eng: 20, tam: 20, how: 'one' }],
      eng: [100, 98, 96, 90, 80, 60, 40, 20, 0], hist: '3점 만점 가산, 4등급 2.4', notes: ['통합과학을 쓰면 백분위에 10%를 더 줘요. 아래 계산에는 넣지 않았어요.'], page: 40,
      cuts: [{ unit: '화학·생명과학대학', group: '나', cut: 78.7 }],
    },
  },
  {
    id: 'inu', name: '인천대학교',
    susi: {
      track: '교과성적우수자', mix: '교과 100', scope: SCI, page: 33, max: 350,
      parts: [{ label: '국·수·영·과 전 과목', kinds: RANK4, weight: 100, groupW: { kor: 20, math: 30, eng: 30, sci: 20 } }],
      bands: [[1.17, 350], [1.33, 349], [1.49, 347], [1.67, 345], [1.83, 343], [1.99, 341], [2.17, 338], [2.33, 335], [2.49, 332], [2.67, 329], [2.83, 325], [2.99, 321], [3.17, 317], [3.33, 313], [3.49, 307], [3.67, 300], [3.83, 280], [3.99, 250], [5, 200]],
      note: '교과별 평균 등급을 점수표로 바꿔요. 이수 학점 가산점(학점 합 × 0.05)은 계산에서 뺐어요.', min: { n: 2, sum: 7 },
    },
    jungsi: {
      track: '수능(일반학생)', group: '가·나·다', types: [{ kor: 25, math: 35, eng: 20, tam: 20, how: 'one' }],
      eng: [100, 98, 95, 85, 60, 50, 30, 10, 0], hist: '응시만 하면 돼요', notes: [], page: 35,
      cuts: [{ unit: '생명공학전공', group: '가', cut: 82 }, { unit: '생명과학전공', group: '가', cut: 77 }, { unit: '분자의생명전공', group: '가', cut: 78 }],
    },
  },
  {
    id: 'cuk', name: '가톨릭대학교',
    susi: {
      track: '지역균형', mix: '교과 90 + 출결 10', scope: CORE, page: 21, max: 100,
      parts: [{ label: '국·수·영·사·과 전 과목', kinds: { common: 'rankOrAch', general: 'rankOrAch', career: 'ach', fusion: 'ach' }, weight: 100, table: [100, 98, 96, 85, 70] }],
      note: '진로·융합선택은 성취도로 봐요.', min: { n: 2, sum: 7 },
    },
    jungsi: {
      track: '수능(일반전형Ⅰ)', group: '가', types: [{ kor: 40, math: 20, eng: 20, tam: 20, how: 'one' }], swap: ['kor', 'math'],
      eng: [100, 98, 95, 85, 70, 50, 30, 10, 0], hist: '4등급까지 만점, 5등급 −1', notes: ['국어와 수학 중 잘 본 쪽을 40%로 봐요.'], page: 30, cuts: [],
    },
  },
  {
    id: 'smu', name: '상명대학교',
    susi: {
      track: '고교추천', mix: '교과 95 + 출결 5', scope: 'all', page: 15, max: 100,
      parts: [{ label: '석차등급 있는 전 과목', kinds: RANK4, weight: 100, table: [100, 95, 93, 70, 0] }],
      min: null,
    },
    jungsi: {
      track: '수능(수능전형)', group: '나', types: [{ kor: 30, math: 35, eng: 25, tam: 10, how: 'one' }],
      eng: [100, 98, 96, 94, 90, 80, 60, 40, 0], hist: '10점 만점 가산, 4등급 9.4', notes: ['통합과학을 쓰면 5%를 더 줘요. 아래 계산에는 넣지 않았어요.'], page: 34,
      cuts: [{ unit: '생명공학전공', group: '나', cut: 84 }, { unit: '화학에너지공학전공', group: '나', cut: 83 }],
    },
  },
  {
    id: 'ajou', name: '아주대학교',
    susi: {
      track: '고교추천', mix: '교과 90 + 출결 10', scope: CORE, page: 4, max: 100,
      parts: [{ label: '국·영·수·사·과 전 과목', kinds: { common: 'mix', general: 'mix', career: 'mix', fusion: 'mixSci' }, weight: 100, cap: { kind: 'fusion', n: 5 }, table: [100, 96, 90, 80, 0] }],
      note: '과목마다 석차등급 80%, 성취도 20%로 점수를 매겨요.', min: { n: 2, sum: 5 },
    },
    jungsi: {
      track: '수능(일반전형2)', group: '나', types: [{ kor: 20, math: 40, eng: 10, tam: 30, how: [5, 25] }],
      eng: [100, 98, 96, 84, 60, 40, 20, 10, 0], hist: '4등급까지 만점, 5등급 −5(1000점 중)', notes: [], page: 9, cuts: [],
    },
  },
  {
    id: 'gachon', name: '가천대학교',
    susi: {
      track: '학생부우수자', mix: '교과 100', scope: CORE, page: 5, max: 100,
      parts: [{ label: '낮은 10과목을 뺀 나머지', kinds: RANK4, weight: 100, drop: [{ groups: ['kor', 'math', 'eng'], n: 5 }, { groups: ['soc', 'sci'], n: 5 }], table: [100, 99, 98, 80, 30] }],
      note: '국·수·영에서 5과목, 사·과에서 5과목을 빼고 평균을 내요.',
      min: { n: 2, sum: 6, note: '국어나 수학이 들어가면 1개 등급을 올려 주는데, 여기서는 빼고 봤어요.' },
    },
    jungsi: {
      track: '일반전형1', group: '가·나·다', types: [{ kor: 0, math: 0, eng: 0, tam: 0, how: 'one' }], order: { of: ['kor', 'math', 'eng', 'tam'], w: [5, 4, 3, 2] },
      eng: [98, 95, 92, 86, 80, 60, 50, 40, 30], hist: '응시만 하면 돼요', notes: ['국·수·영·탐을 잘 본 순서로 5:4:3:2로 봐요.'], page: 24, cuts: [],
    },
  },
  {
    id: 'gnu', name: '경상국립대학교',
    susi: {
      track: '일반전형', mix: '교과 100', scope: CORE, page: 9, max: 200,
      parts: [{ label: '국·영·수·사·과 전 과목', kinds: { common: 'mix', general: 'mix', career: 'mix', fusion: 'mixSci' }, weight: 100, table: [200, 160, 120, 80, 0] }],
      note: '과목마다 석차등급 80%, 성취도 20%로 점수를 매겨요. 기본점수 800점은 뺐어요.',
      min: { n: 2, sum: 10, note: '생명과학부 기준이에요.' },
    },
    jungsi: {
      track: '수능(일반전형)', group: '나', types: [{ kor: 20, math: 30, eng: 20, tam: 30, how: [10, 20] }],
      eng: [200, 196, 192, 188, 184, 180, 176, 172, 168], hist: '응시만 하면 돼요', notes: [], page: 16, cuts: [],
    },
  },
];

const J = (id: string) => UNIVS.find((u) => u.id === id)!.jungsi;
const ALL_RANK: SusiPart = { label: '석차등급 있는 전 과목', kinds: RANK4, weight: 100 };

/** 정시에 내신·학생부가 들어가는 대학(합격선이 높은 순서로 정리). 여대는 뺌 */
export const MIXED: MixedUniv[] = [
  {
    id: 'snu', name: '서울대학교', csat: 60, rec: 40, how: 'review', scale: 'pct',
    looks: '과목 이수와 성취, 세부능력을 보고 A+(40점)부터 C(35점)까지 매겨요. 한 단계가 1점이고, 백분위로 치면 약 1.7점이에요.',
    recNote: '1단계는 수능 등급만으로 3배수를 뽑고, 2단계에서 교과역량평가가 들어가요.',
    jungsi: {
      track: '일반전형', group: '나', types: [{ kor: 100, math: 120, tam: 80, how: [30, 50] }], eng: [0, 0.5, 2, 4, 6, 8, 10, 12, 14], engMinus: true,
      hist: '1단계에서 등급 점수로 반영', notes: ['자연과학대학·공과대학·농업생명과학대학 기준이에요.'], page: 15,
      cuts: [{ unit: '생명과학부', group: '나', cut: 97 }, { unit: '식품·동물생명공학부', group: '나', cut: 96 }, { unit: '응용생물화학부', group: '나', cut: 96 }],
    },
  },
  {
    id: 'yonsei', name: '연세대학교', csat: 90, rec: 10, how: 'review', scale: 'std',
    looks: '교과학습발달상황과 출결을 바탕으로 100점 만점의 서류평가를 해요.',
    jungsi: {
      track: '일반전형 유형Ⅱ(자연)', group: '가', types: [{ kor: 200, math: 300, eng: 100, tam: 300, how: [100, 200] }], eng: [100, 95, 87.5, 75, 60, 40, 25, 12.5, 5],
      hist: '4등급까지 만점, 5등급 −0.2', notes: [], page: 24, cuts: [{ unit: '생화학과', group: '가', cut: 97 }, { unit: '생명공학과', group: '가', cut: 94 }],
    },
  },
  {
    id: 'korea', name: '고려대학교', csat: 80, rec: 20, how: 'score', scale: 'pct', need: '2028년 2월 졸업 예정자만',
    record: { scope: 'all', max: 100, parts: [{ label: '전 교과 전 과목', kinds: { common: 'rankOrAch', general: 'rankOrAch', career: 'rankOrAch', fusion: 'rankOrAch' }, weight: 100, table: [100, 95, 83, 67, 55] }] },
    recNote: '석차등급이 없는 과목은 성취도로 넣어요. 3학년 2학기까지 들어가요.', cutNote: '합격선은 작년 일반전형 것이에요.',
    jungsi: { ...J('korea'), track: '교과우수전형', page: 25 },
  },
  {
    id: 'sogang', name: '서강대학교', csat: 80, rec: 10, extra: '출결 10', how: 'score', scale: 'std', need: '졸업 예정자 중 학교장 추천',
    record: {
      scope: 'all', max: 50, bands: [[2, 50], [3, 49.5], [4, 48], [4.5, 45], [5, 0]],
      parts: [{ label: '체육·예술 뺀 상위 12과목', kinds: { common: 'bestIfRank', general: 'bestIfRank', career: 'bestIfRank', fusion: 'best' }, weight: 100, pick: 12 }],
    },
    recNote: '과목마다 석차등급과 성취도 중 좋은 쪽을 써요. 평균 2등급까지는 만점이에요.', cutNote: '합격선은 작년 일반전형 것이에요.',
    jungsi: { ...J('sogang'), track: '지역균형', group: '나', page: 32 },
  },
  {
    id: 'skku', name: '성균관대학교', csat: 0, rec: 100, how: 'review', scale: 'std', min: { n: 3, sum: 6, five: true },
    looks: '수능은 최저 기준으로만 쓰고, 학생부 서류평가 100%로 뽑아요.',
    jungsi: { track: '융합인재(정시)', group: '다', types: J('skku').types, hist: '필수 응시', notes: [], page: 29, cuts: [] },
  },
  {
    id: 'hanyang', name: '한양대학교', csat: 90, rec: 10, how: 'review', scale: 'std', looks: '학생부종합평가로 봐요.',
    jungsi: {
      track: '일반전형(자연)', group: '가·나·다', types: [{ name: 'A', kor: 30, math: 35, eng: 10, tam: 25, how: 'half' }, { name: 'B', kor: 35, math: 40, eng: 10, tam: 15, how: 'half' }], swap: ['kor', 'math'],
      hist: '1등급 만점, 등급마다 −0.1', notes: ['국어와 수학 중 잘 본 쪽을 더 크게 봐요.', '영어 점수표는 모집요강에서 나와요.'], page: 27,
      cuts: [{ unit: '생명공학과', group: '나', cut: 94 }, { unit: '화학과', group: '나', cut: 93 }, { unit: '생명과학과', group: '나', cut: 92 }],
    },
  },
  {
    id: 'cau', name: '중앙대학교', csat: 67, rec: 33, how: 'review', scale: 'std', looks: '서류평가 33%로 봐요. 2028학년도에 새로 생겼어요.', min: { n: 3, sum: 7, five: true, hist: 4 },
    cutNote: '새로 생긴 전형이라 작년 일반전형 합격선을 보여 줘요.',
    jungsi: { ...J('cau'), track: '수능67', group: '모집요강 확인', types: [{ kor: 30, math: 35, eng: 10, tam: 25, how: [10, 15] }], notes: ['영어 점수표는 모집요강에서 나와요.'], page: 32 },
  },
  {
    id: 'uos', name: '서울시립대학교', csat: 80, rec: 18, extra: '출결 2', how: 'score', scale: 'std',
    record: { scope: 'all', parts: [ALL_RANK] },
    recNote: '석차등급이 있는 전 교과 전 과목이 들어가요. 등급별 점수표는 모집요강에서 나와요.', cutNote: '생명과학과 합격선은 공개된 값을 찾지 못했어요.',
    jungsi: {
      track: '일반전형(자연)', group: '가·나·다', types: [{ kor: 30, math: 40, tam: 30, how: 'half' }], eng: [0, 2, 8, 16, 28, 40, 56, 72, 80], engMinus: true,
      hist: '1등급 만점, 등급마다 −2', notes: ['통합과학 표준점수에 3%를 더 줘요. 아래 계산에는 넣지 않았어요.'], page: 20, cuts: [{ unit: '융합응용화학과', group: '다', cut: 91 }],
    },
  },
  {
    id: 'khu', name: '경희대학교', csat: 90, rec: 5, extra: '출결·봉사 5', how: 'score', scale: 'std',
    record: { scope: SCI, hist: true, parts: [{ label: '국·수·영·과·한국사 상위 18과목', kinds: { common: 'bestIfRank', general: 'bestIfRank', career: 'bestIfRank', fusion: 'bestIfRank' }, weight: 100, pick: 18 }] },
    recNote: '과목마다 석차등급과 성취도 중 좋은 쪽을 써요. 점수표는 모집요강에서 나와요.',
    jungsi: { ...J('khu'), track: '수능·학생부형', notes: ['영어는 2등급까지 감점이 없어요.', '수학 18학점(5과목), 과학 20학점(6과목)을 채우면 4점씩 더 줘요.'] },
  },
  {
    id: 'konkuk', name: '건국대학교', csat: 90, rec: 10, how: 'review', scale: 'std', looks: '교과 이수 내역과 세부능력을 정성으로 봐요.', cutNote: '합격선은 작년 일반학과 것이에요.',
    jungsi: { ...J('konkuk'), track: 'KU일반 단과대학 자유전공학부', group: '모집요강 확인' },
  },
  {
    id: 'dongguk', name: '동국대학교', csat: 80, rec: 20, how: 'review', scale: 'std', looks: '학습역량 30%, 진로·탐구역량 50%, 성실성(출결) 20%로 봐요. 지원 학과와 이어지는 과목을 들었는지가 중요해요.',
    jungsi: {
      track: '일반전형(자연)', group: '가·나·다', types: [{ kor: 25, math: 35, eng: 15, tam: 25, how: [10, 15] }], eng: [200, 199, 197, 190, 180, 140, 90, 20, 0],
      hist: '4등급까지 만점, 5등급 −2', notes: ['영어 3등급까지 감점이 아주 작아요.'], page: 37,
      cuts: [{ unit: '의생명공학과', group: '나', cut: 90 }, { unit: '화공생물공학과', group: '나', cut: 90 }, { unit: '생명과학과', group: '가', cut: 87 }],
    },
  },
  {
    id: 'hongik', name: '홍익대학교', file: '홍익대학교(서울)', csat: 90, rec: 10, how: 'score', scale: 'std',
    record: { scope: SCI, max: 100, parts: [{ label: '국·수·영·과 일반·진로선택', kinds: { general: 'ach', career: 'ach' }, weight: 100, table: [100, 90, 70, 40, 0] }] },
    recNote: '성취도만 보고, 1학년 공통과목은 안 들어가요. 3학년 2학기까지 들어가요.',
    jungsi: {
      track: '수능우수자(자연)', group: '다', types: [{ kor: 20, math: 35, eng: 10, tam: 35, how: [20, 15] }], eng: [100, 95, 88, 79, 68, 55, 40, 23, 4],
      hist: '3등급까지 만점, 4등급 −0.1', notes: [], page: 20, cuts: [{ unit: '신소재·화공시스템공학부', group: '다', cut: 90 }],
    },
  },
  {
    id: 'pusan', name: '부산대학교', csat: 80, rec: 20, how: 'review', scale: 'std', looks: '학업충실도평가로 교과 이수 노력과 성취 수준, 출결을 봐요.',
    jungsi: {
      track: '수능전형(자연)', group: '가·나', types: [{ kor: 160, math: 240, eng: 160, tam: 240, how: [60, 180] }], eng: [160, 158, 155, 150, 145, 140, 135, 130, 125],
      hist: '등급 점수를 더해 줌', notes: [], page: 33,
      cuts: [{ unit: '화공생명공학과', group: '가', cut: 87 }, { unit: '생명과학과', group: '나', cut: 80 }, { unit: '분자생물학과', group: '가', cut: 78 }],
    },
  },
  {
    id: 'knu', name: '경북대학교', csat: 90, rec: 10, how: 'score', scale: 'std',
    record: { scope: CORE, max: 100, parts: [{ label: '국·수·영·사·과 석차등급 전 과목', kinds: RANK4, weight: 100, table: [100, 99, 97, 94, 0] }] },
    recNote: '4등급까지는 점수 차이가 아주 작아요. 3학년 2학기까지 들어가요.',
    jungsi: {
      track: '일반학생(자연)', group: '가·나·다', types: [{ kor: 200, math: 300, eng: 100, tam: 300, how: [100, 200] }], eng: [100, 97, 92, 87, 82, 77, 72, 67, 62],
      hist: '4등급까지 10점, 5등급 9.8점', notes: [], page: 44,
      cuts: [{ unit: '생명공학부', group: '나', cut: 84 }, { unit: '화학과', group: '나', cut: 81 }, { unit: '생물학과', group: '나', cut: 80 }],
    },
  },
  {
    id: 'sejong', name: '세종대학교', csat: 90, rec: 10, how: 'review', scale: 'std', looks: '학생부 교과를 정성으로 봐요.', cutNote: '새 전형이라 작년 일반학생 합격선을 보여 줘요.',
    jungsi: { ...J('sejong'), track: '일반학생(융합형)', types: [{ kor: 20, math: 35, eng: 20, tam: 25, how: [10, 15] }], page: 22 },
  },
  {
    id: 'dankook', name: '단국대학교', file: '단국대학교(죽전)', csat: 90, rec: 10, how: 'review', scale: 'pct', looks: '진로적합성과 학교생활 성실성을 정성으로 봐요.',
    jungsi: {
      track: '일반학생(죽전 자연)', group: '모집요강 확인', types: [{ kor: 25, math: 35, eng: 20, tam: 20, how: [5, 15] }], eng: [100, 98, 95, 85, 70, 40, 15, 5, 0],
      hist: '5점 만점 가산, 5등급 1점', notes: ['천안 바이오융합대학은 국 20, 수 40, 영 20, 탐구 1과목 20이에요.'], page: 33, cuts: [{ unit: '화학공학과(죽전)', group: '가', cut: 82 }],
    },
  },
  {
    id: 'kyonggi', name: '경기대학교', csat: 95, rec: 5, how: 'score', scale: 'pct',
    record: { scope: 'all', max: 100, parts: [{ label: '전 교과 상위 12과목', kinds: { common: 'rank', general: 'rank', career: 'bestIfRank', fusion: 'best' }, weight: 100, pick: 12, cap: { kind: 'fusion', n: 4 }, table: [100, 99, 98, 95, 0] }] },
    recNote: '진로·융합선택은 석차등급과 성취도 중 좋은 쪽을 써요.',
    jungsi: {
      track: '일반학생Ⅱ(자유전공학부)', group: '나', types: [{ kor: 20, math: 35, eng: 20, tam: 25, how: 'best64' }], swap: ['kor', 'math'], eng: [100, 99, 96, 92, 80, 70, 60, 50, 0],
      hist: '5등급까지 감점 없음', notes: [], page: 30, cuts: [{ unit: '자유전공학부(수원)', group: '나', cut: 79 }],
    },
  },
  {
    id: 'cnu', name: '충남대학교', csat: 80, rec: 15, extra: '출결 5', how: 'score', scale: 'std',
    record: { scope: 'all', max: 100, parts: [{ label: '체육·예술 뺀 전 과목', kinds: { common: 'mix', general: 'mix', career: 'mix', fusion: 'mix' }, weight: 100, mixW: 0.5, table: [100, 80, 60, 20, 0], achTable: [100, 90, 70, 30, 0] }] },
    recNote: '석차등급과 성취도를 반씩 봐요. 등급이 내려갈수록 점수가 크게 깎여요.',
    jungsi: {
      track: '일반(자연)', group: '가·나', types: [{ kor: 90, math: 120, tam: 90, how: [30, 60] }], eng: [0, 2, 5, 8, 11, 14, 18, 22, 26], engMinus: true,
      hist: '등급에 따라 최대 −2', notes: [], page: 33, cuts: [{ unit: '생물과학과', group: '가', cut: 77 }, { unit: '미생물·분자생명과학과', group: '가', cut: 76 }],
    },
  },
];
