import { describe, expect, it } from 'vitest';
import { noteInfo, noteScore, readNote } from '../lib/notebook';
import { bookKey, gradeGroup, readAnswers, type TextItem, type TextPage } from '../lib/answers';

// 지어낸 시험지: 실제 문제·답은 저장소에 넣지 않는다
const t = (s: string, x: number, y: number, h = 10): TextItem => ({ s, x, y, h, w: s.length * 5 });
const ans = ['②', '④', '①', '12'];
const page = (style: 'a' | 'b', bad = false): TextPage[] => {
  const head = (n: number, y: number) => (style === 'a' ? [t(`${n}.`, 54, y), t('정답', 66, y), t(ans[n - 1], 90, y), t('3점 · 가짜 9쪽 1번', 300, y)] : [t(`${n}. ${bad && n === 3 ? '⑤' : ans[n - 1]}`, 54, y)]);
  const col = (i: number) => 130 + i * 50;
  return [
    { w: 595, h: 842, items: [t('가짜 주간 오답 7회 정답과 해설', 200, 60, 18), t(style === 'a' ? '수학 영역(가짜) · 4문항' : '과학탐구 영역(가짜과학) · 4문항', 160, 82),
      t('번호', 70, 120), ...[1, 2, 3, 4].map((n, i) => t(String(n), col(i), 120)), t('정답', 70, 139), ...ans.map((a, i) => t(a, col(i), 139)),
      t('배점', 70, 158), ...['3', '4', '1.5', '2.5'].map((a, i) => t(a, col(i), 158)), t('구분', 70, 176), ...['원문항', '변형', '원', '변'].map((a, i) => t(a, col(i) - 3, 176)),
      ...head(1, 300), t('풀이 하나', 54, 330), ...head(2, 400), t('풀이 둘 앞', 54, 430)] },
    { w: 595, h: 842, items: [t('풀이 둘 뒤', 54, 60), ...head(3, 200), t('풀이 셋', 54, 230), ...head(4, 300), t('풀이 넷', 54, 330)] },
  ];
};

describe('주간 오답 해설 읽기', () => {
  for (const st of ['a', 'b'] as const) it(`정답·배점·구분·해설 자리 (${st})`, () => {
    const g = readAnswers(page(st)), info = noteInfo(g)!;
    expect([info.subject, info.round, info.name]).toEqual(st === 'a' ? ['math', 7, '가짜 주간 오답 7회'] : ['sci', 7, '가짜과학 주간 오답 7회']);
    expect(g[0].items.map((q) => [q.no, q.kind, q.ans, q.pt, q.tag])).toEqual([['1', 'choice', '2', 3, '원문항'], ['2', 'choice', '4', 4, '변형'], ['3', 'choice', '1', 1.5, '원문항'], ['4', 'number', '12', 2.5, '변형']]);
    expect(g[0].items.map((q) => q.segs.map((s) => s.p))).toEqual([[1], [1, 2], [2], [2]]); // 2번은 다음 쪽으로 이어짐
    expect(g[0].items[0].segs[0].y1).toBeLessThan(400);
    expect(bookKey(g, null, 2, 1)).toMatch(/^note-(math|sci)-\w+-7$/);
  });
  it('정답표와 해설 답이 다르면 읽지 않는다', () => expect(readNote(page('b', true))).toBeNull());
  it('점수와 원문항·변형 틀린 수, 모름은 틀림', () => {
    const g = readAnswers(page('a'))[0], r = gradeGroup(g, { 1: '2', 2: '1', 3: '?', 4: '12' }, undefined, 'x');
    expect(noteScore(g, r.mine, r.wrong)).toEqual({ got: 5.5, full: 11, same: 1, varied: 1 });
  });
});
