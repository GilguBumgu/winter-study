// 성적: 내신(5등급제, 학점 가중 평균)·모의고사(9등급) 계산과 붙여넣기 읽기
import type { GradeGroup, MockScore, MockSubject, SchoolGrade, SubjectKind, Term } from '../types';

export const TERMS: { id: Term; label: string }[] = [
  { id: '1-1', label: '1학년 1학기' }, { id: '1-2', label: '1학년 2학기' },
  { id: '2-1', label: '2학년 1학기' }, { id: '2-2', label: '2학년 2학기' },
  { id: '3-1', label: '3학년 1학기' }, { id: '3-2', label: '3학년 2학기' },
];
export const GROUPS: { id: GradeGroup; label: string }[] = [
  { id: 'kor', label: '국어' }, { id: 'math', label: '수학' }, { id: 'eng', label: '영어' },
  { id: 'soc', label: '사회·한국사' }, { id: 'sci', label: '과학' }, { id: 'etc', label: '기타' },
];
/** max = 원점수 만점 */
export const MOCK_SUBJECTS: { id: MockSubject; label: string; max: number }[] = [
  { id: 'kor', label: '국어', max: 100 }, { id: 'math', label: '수학', max: 100 }, { id: 'eng', label: '영어', max: 100 },
  { id: 'hist', label: '한국사', max: 50 }, { id: 'soc', label: '통합사회', max: 50 }, { id: 'sci', label: '통합과학', max: 50 },
];

/** 과목 이름으로 교과 짐작(틀리면 화면에서 고침) */
export function guessGroup(name: string): GradeGroup {
  const n = name.replace(/\s/g, '');
  if (/스포츠|연주|정보|인공지능|한문|일본어|중국어|제2외국어|기술|가정|체육|운동|음악|미술|진로|교양/.test(n)) return 'etc';
  if (/영어|영미/.test(n)) return 'eng';
  if (/국어|문학|독서|화법|언어|작문|매체/.test(n)) return 'kor';
  if (/수학|대수|미적분|확률|통계|기하/.test(n)) return 'math';
  if (/사회|한국사|역사|세계사|지리|윤리|정치|경제|법과|문화|시민/.test(n)) return 'soc';
  if (/과학|물리|화학|생명|지구|역학|물질|세포|유전|우주|행성/.test(n)) return 'sci';
  return 'etc';
}

export const KINDS: { id: SubjectKind; label: string }[] = [
  { id: 'common', label: '공통' }, { id: 'general', label: '일반선택' }, { id: 'career', label: '진로선택' }, { id: 'fusion', label: '융합선택' },
];
/** 과목 이름으로 종류 짐작(2022 개정 교육과정 보통교과 기준) */
export function guessKind(name: string): SubjectKind {
  const n = name.replace(/\s/g, '').replace(/II$|2$/, 'Ⅱ').replace(/·/g, '');
  if (/^공통|^한국사|^통합사회|^통합과학|^과학탐구실험/.test(n)) return 'common';
  if (/독서토론과글쓰기|매체의사소통|언어생활탐구|수학과문화|실용통계|수학과제탐구|실생활영어회화|미디어영어|세계문화와영어|여행지리|현대세계|사회문제탐구|금융과경제|윤리문제탐구|기후변화|과학의역사와문화|융합과학탐구|음악과미디어|미술과매체/.test(n)) return 'fusion';
  if (/^기하$|^미적분Ⅱ|경제수학|인공지능수학|직무|주제탐구독서|문학과영상|영미문학|영어발표와토론|심화|한국지리탐구|도시의미래|동아시아역사기행|^정치$|^법과사회$|^경제$|^윤리와사상$|인문학과윤리|국제관계|역학과에너지|전자기와양자|물질과에너지|화학반응의세계|세포와물질대사|생물의유전|지구시스템과학|행성우주과학|회화$|연주와창작|감상과비평/.test(n)) return 'career';
  return 'general';
}
export const kindOf = (g: Pick<SchoolGrade, 'subject' | 'kind'>): SubjectKind => g.kind ?? guessKind(g.subject);

/** 학점 가중 평균 등급. 등급 없는 과목(성취도만)은 뺀다 */
export function avgGrade(list: SchoolGrade[]): number | null {
  let sum = 0, cr = 0;
  for (const g of list) if (g.grade != null) { sum += g.grade * g.credits; cr += g.credits; }
  return cr ? sum / cr : null;
}
export const isCore = (g: SchoolGrade) => g.group !== 'etc';

export const mocksByDate = (xs: MockScore[]) => [...xs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

export type ParsedGrade = Omit<SchoolGrade, 'id'>;

/** 한 줄에 한 과목: "1-1, 공통국어1, 4, 2, A" (학기, 과목, 학점, 등급, 성취도). 쉼표나 탭으로 나누고, 등급 없으면 '-' */
export function parseGrades(text: string): { ok: ParsedGrade[]; bad: { line: number; text: string }[] } {
  const ok: ParsedGrade[] = [];
  const bad: { line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const c = raw.split(/[,\t]/).map((x) => x.trim());
    const term = TERMS.find((t) => t.id === c[0]?.replace(/\s/g, ''))?.id;
    const subject = c[1] ?? '';
    const credits = Number(c[2]);
    const rest = c.slice(3).filter((x) => x && x !== '-');
    const grade = rest.find((x) => /^[1-5](등급)?$/.test(x));
    const achieve = rest.find((x) => /^[A-Ea-e]$/.test(x))?.toUpperCase() as SchoolGrade['achieve'];
    const known = rest.length === (grade ? 1 : 0) + (achieve ? 1 : 0);
    if (!term || !subject || !(credits > 0 && credits <= 10) || !known || (!grade && !achieve)) { bad.push({ line: i + 1, text: raw.trim() }); return; }
    ok.push({ term, subject, group: guessGroup(subject), credits, ...(grade ? { grade: parseInt(grade, 10) } : {}), ...(achieve ? { achieve } : {}) });
  });
  return { ok, bad };
}

/** 같은 학기·같은 과목은 새 값으로 바꾸고, 나머지는 추가 */
export function mergeGrades(cur: SchoolGrade[], add: ParsedGrade[], newId: () => string): SchoolGrade[] {
  const out = [...cur];
  for (const g of add) {
    const i = out.findIndex((x) => x.term === g.term && x.subject === g.subject);
    if (i >= 0) out[i] = { ...g, ...(out[i].kind ? { kind: out[i].kind } : {}), id: out[i].id }; else out.push({ ...g, id: newId() });
  }
  return out;
}

export type ParsedMock = Omit<MockScore, 'id'>;
const MOCK_KEY: Record<string, MockSubject> = { 국: 'kor', 국어: 'kor', 수: 'math', 수학: 'math', 영: 'eng', 영어: 'eng', 한: 'hist', 한국사: 'hist', 사: 'soc', 통합사회: 'soc', 과: 'sci', 통합과학: 'sci' };

/** 한 줄에 시험 하나: "2026-03-26, 고2 3월, 국 90 1 97, 영 92 1" (날짜, 이름, 과목 원점수 등급 백분위). 모르는 값은 '-' */
export function parseMocks(text: string): { ok: ParsedMock[]; bad: { line: number; text: string }[] } {
  const ok: ParsedMock[] = [];
  const bad: { line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const [date = '', name = '', ...subs] = raw.split(',').map((x) => x.trim());
    const scores: ParsedMock['scores'] = {};
    const good = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && !!name && subs.length > 0 && subs.every((x) => {
      const [key, ...v] = x.split(/\s+/);
      const id = MOCK_KEY[key];
      if (!id || scores[id] || v.length < 1 || v.length > 3) return false;
      const [r, g, p] = [0, 1, 2].map((k) => (v[k] == null || v[k] === '-' ? undefined : Number(v[k])));
      const max = MOCK_SUBJECTS.find((m) => m.id === id)!.max;
      if (r != null && !(r >= 0 && r <= max)) return false;
      if (g != null && !(Number.isInteger(g) && g >= 1 && g <= 9)) return false;
      if (p != null && !(p >= 0 && p <= 100)) return false;
      if (r == null && g == null && p == null) return false;
      scores[id] = { ...(r != null ? { raw: r } : {}), ...(g != null ? { grade: g } : {}), ...(p != null ? { pct: p } : {}) };
      return true;
    });
    if (good) ok.push({ date, name, scores }); else bad.push({ line: i + 1, text: raw.trim() });
  });
  return { ok, bad };
}

/** 같은 날짜의 시험은 새 값으로 바꾸고, 나머지는 추가 */
export function mergeMocks(cur: MockScore[], add: ParsedMock[], newId: () => string): MockScore[] {
  const out = [...cur];
  for (const m of add) {
    const i = out.findIndex((x) => x.date === m.date);
    if (i >= 0) out[i] = { ...m, id: out[i].id }; else out.push({ ...m, id: newId() });
  }
  return out;
}
