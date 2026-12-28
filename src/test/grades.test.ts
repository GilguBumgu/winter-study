import { describe, expect, it } from 'vitest';
import { avgGrade, guessGroup, mergeGrades, parseGrades } from '../lib/grades';
describe('성적', () => {
  it('붙여넣기: 등급·성취도를 읽고 틀린 줄을 알려 준다', () => {
    const r = parseGrades('1-1, 공통국어1, 4, 2, A\n1-1\t체육1\t2\t-\tA\n\n4-1, 국어, 4, 2\n1-1, 수학, 4, 7');
    expect(r.ok).toEqual([
      { term: '1-1', subject: '공통국어1', group: 'kor', credits: 4, grade: 2, achieve: 'A' },
      { term: '1-1', subject: '체육1', group: 'etc', credits: 2, achieve: 'A' }]);
    expect(r.bad.map((b) => b.line)).toEqual([4, 5]);
  });
  it('학점 가중 평균, 등급 없는 과목 제외', () => {
    const { ok } = parseGrades('1-1, 공통국어1, 4, 2\n1-1, 한국사1, 2, 5\n1-1, 체육1, 9, -, A');
    expect(avgGrade(ok.map((g, i) => ({ ...g, id: `${i}` })))).toBe(3);
    expect(avgGrade([])).toBeNull();
  });
  it('같은 학기 같은 과목은 id를 지키며 교체', () => {
    const a = mergeGrades([], parseGrades('1-1, 공통수학1, 4, 3').ok, () => 'x');
    const b = mergeGrades(a, parseGrades('1-1, 공통수학1, 4, 2\n1-2, 공통수학2, 4, 1').ok, () => 'y');
    expect(b.map((g) => [g.id, g.grade])).toEqual([['x', 2], ['y', 1]]);
  });
  it('교과 짐작', () => {
    expect(['화법과 언어', '미적분Ⅰ', '영미 문학 읽기', '통합사회1', '물리학', '정보', '스포츠 문화', '스포츠 과학'].map(guessGroup)).toEqual(['kor', 'math', 'eng', 'soc', 'sci', 'etc', 'etc', 'etc']);
  });
});
