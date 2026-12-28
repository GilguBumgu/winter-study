// 성적: 내신(5등급제, 학점 가중 평균)·모의고사(9등급) 계산과 붙여넣기 읽기
import type { GradeGroup, MockScore, MockSubject, SchoolGrade, Term } from '../types';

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
    if (i >= 0) out[i] = { ...g, id: out[i].id }; else out.push({ ...g, id: newId() });
  }
  return out;
}
