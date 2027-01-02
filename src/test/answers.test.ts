import { syncJobs } from '../lib/booksync';
import { describe, expect, it } from 'vitest';
import { bookKey, classify, grade, gradeGroup, isMarked, layoutOf, markPlan, markQueue, readAnswers, readIndex, targets, type AnswerGroup, type TextItem, type TextPage } from '../lib/answers';

// 실제 교재 내용이 아니라 모양만 흉내 낸 가짜 답지
const T = (s: string, x: number, y: number, h = 9.5, w = s.length * h * 0.6): TextItem => ({ s, x, y, h, w });
const page = (items: TextItem[]): TextPage => ({ w: 610, h: 760, items: [...items, ...Array.from({ length: 24 }, (_, i) => [T('풀이 줄 풀이 줄 풀이 줄', 80, 70 + i * 25), T('풀이 줄 풀이 줄 풀이 줄', 330, 70 + i * 25)]).flat()] });
const q = (no: string, ans: string, x: number, y: number) => [T(no, x, y, 12), T('답', x + 24, y - 1, 7), T(ans, x + 34, y)];

const kick = () => {
  const p1 = page([
    T('지수', 130, 55, 11.5), T('Check', 110, 80, 9), T('본책 9', 240, 80, 7), T('~', 258, 80, 7), T('12', 264, 80, 7), ...q('1', '3', 80, 110),
    T('필수 예제', 95, 200, 8), T('본책 14', 240, 200, 7), T('~', 258, 200, 7), T('18', 264, 200, 7),
    ...q('1', '①', 80, 230), ...q('1-1', '④', 80, 330), ...q('2-1', '-7', 330, 100),
    T('단원', 332, 300, 8), T('마무리', 350, 300, 8), T('본책 19', 500, 300, 7), ...Array.from({ length: 6 }, (_, i) => q(String(i + 1), '②', 330, 330 + i * 50)).flat(),
  ]);
  const more = Array.from({ length: 12 }, (_, k) => page([
    T('로그', 130, 55, 11.5), T('본책 ' + (30 + k), 240, 80, 7), T('단원 마무리', 95, 80, 8), ...Array.from({ length: 10 }, (_, i) => q(String(i + 1), '⑤', i < 5 ? 80 : 330, 110 + (i % 5) * 60)).flat(),
  ]));
  return [p1, ...more];
};

describe('답지 읽기', () => {
  const g = readAnswers(kick());
  it('단원·종류·쪽·번호·정답', () => {
    expect(layoutOf(kick())).toBe('kick');
    expect(g.slice(0, 3).map((x) => [x.id, x.title, x.kind, x.pages])).toEqual([['본책-9', '지수', 'check', '9~12'], ['본책-14', '지수', 'ex', '14~18'], ['본책-19', '지수', 'end', '19']]);
    expect(g[1].items.map((i) => [i.no, i.kind, i.ans])).toEqual([['1', 'choice', '1'], ['1-1', 'choice', '4'], ['2-1', 'number', '-7']]);
    expect(g[3].title).toBe('로그 (1)'); // 같은 이름이 여러 번이면 번호
    expect(bookKey(g, 'kick', 1, 1)).toBe('kick-alg');
  });
  it('해설 자리: 다음 문항 앞에서 끊고 단이 바뀌면 이어 붙임', () => {
    const [a, b, c] = g[1].items;
    expect(a.segs).toHaveLength(1);
    expect(a.segs[0].y1).toBeLessThan(330);
    expect(b.segs).toHaveLength(2);
    expect(b.segs[1].x0).toBeGreaterThan(b.segs[0].x1 - 1);
    expect(b.segs[1].y1).toBeLessThan(c.segs[0].y0 + 1);
  });
  it('모르는 답지: 번호가 이어지고 답이 고루 섞인 곳만', () => {
    const rows = (f: (i: number) => string, n = 12) => Array.from({ length: n }, (_, i) => [T(`0${i + 1}`, 80, 100 + i * 40), T(f(i), 100, 100 + i * 40)]).flat();
    const r = readAnswers([page(rows((i) => '①②③④⑤'[i % 5]))]);
    expect(r).toHaveLength(1);
    expect(r[0].items.map((x) => x.no).join()).toBe('1,2,3,4,5,6,7,8,9,10,11,12');
    // 문제집: 번호 옆이 늘 첫 보기 → 정답으로 읽지 않음
    expect(readAnswers([page(rows(() => '①'))])).toEqual([]);
    expect(readAnswers([page([])])).toEqual([]);
  });
});

describe('채점', () => {
  it('정답 종류', () => {
    expect(classify('③')).toEqual({ kind: 'choice', ans: '3' });
    expect(classify('⑤, ②')).toEqual({ kind: 'choice', ans: '25' });
    expect(classify(' 12 ')).toEqual({ kind: 'number', ans: '12' });
    expect(classify('⑴ 3 ⑵ 4').kind).toBe('self');
  });
  it('맞음/틀림', () => {
    expect(grade({ kind: 'choice', ans: '25' }, '52')).toBe(true);
    expect(grade({ kind: 'choice', ans: '25' }, '2')).toBe(false);
    expect(grade({ kind: 'number', ans: '-7' }, '−7')).toBe(true);
    expect(grade({ kind: 'number', ans: '12' }, '012')).toBe(true);
    expect(grade({ kind: 'number', ans: '12' }, '')).toBeNull();
    expect(grade({ kind: 'self', ans: 'x' }, 'x')).toBeNull();
  });
});

describe('채점 순서', () => {
  const g = readAnswers(kick());
  const all = (x: AnswerGroup, v = '1') => gradeGroup(x, Object.fromEntries(targets(x).map((i) => [i.no, i.kind === 'self' ? 'o' : v])), undefined, 't');
  it('예제 밑 문제(n-1) → 단원 마무리, 개념 Check 제외', () => {
    expect(markQueue('kick-alg', g).slice(0, 3).map((x) => x.id)).toEqual(['본책-14', '본책-19', '본책-30']);
    expect(targets(g[1]).map((x) => x.no)).toEqual(['1-1', '2-1']);
  });
  it('시작 앞은 끝난 것, 끝나면 다음으로', () => {
    const p = markPlan('x', g, {}, '본책-19');
    expect(p.now?.id).toBe('본책-19');
    expect(p.done.map((x) => x.id)).toEqual(['본책-14']);
    const p2 = markPlan('x', g, { '본책-19': all(g[2]) }, '본책-19');
    expect(p2.now?.id).toBe('본책-30');
    expect(p2.done.map((x) => x.id)).toEqual(['본책-14', '본책-19']);
  });
  it('빈칸이 남으면 그대로, 넘기면 끝', () => {
    const r = gradeGroup(g[2], { 1: '2', 2: '3' }, undefined, 't');
    expect(r.wrong).toEqual(['2']);
    expect(isMarked(g[2], r)).toBe(false);
    expect(isMarked(g[2], { ...r, done: true })).toBe(true);
    const again = gradeGroup(g[2], { 1: '2', 2: '2' }, r, 't');
    expect([again.wrong, again.ever, again.tries]).toEqual([[], ['2'], 2]);
  });
  it('모름은 틀림으로 세고 다 채점한 것으로 봄', () => {
    const r = gradeGroup(g[2], { 1: '2', 2: '?' }, undefined, 't');
    expect([r.wrong, r.mine['2'], isMarked(g[2], r)]).toEqual([['2'], '?', targets(g[2]).length === 2]);
    const self = { ...g[2], items: [{ ...g[2].items[0], no: '9', kind: 'self' as const }] };
    expect(gradeGroup(self, { 9: '?' }, undefined, 't').wrong).toEqual(['9']);
  });
  it('과학은 문제편만, 본책으로 정해 둔 시작 자리는 같은 차례 문제편으로', () => {
    const mk = (part: string, n: number): AnswerGroup => ({ id: `${part}-${n}`, part, title: '', sub: '', kind: 'set', items: [{ id: '', no: '1', kind: 'choice', ans: '1', segs: [] }] });
    const s = [mk('개념편', 1), mk('개념편', 2), mk('문제편', 1), mk('문제편', 2)];
    expect(markQueue('jnb', s).map((x) => x.id)).toEqual(['문제편-1', '문제편-2']);
    expect(markPlan('jnb', s, {}, '개념편-2').now?.id).toBe('문제편-2');
    expect(markPlan('jnb', s, {}, '문제편-2').next).toEqual([]);
  });
});

describe('답지 연동', () => {
  const b = (id: string, root?: string, size = 1) => ({ id, name: id, file: '', size, pages: 1, groups: [], at: '', ...(root ? { root } : {}) });
  const f = (root: string, gone = false, subject: 'math' | 'sci' = 'math') => ({ name: '', file: '', size: 1, chunks: 1, root, subject, at: '', ...(gone ? { gone } : {}) });
  const ids = (j: ReturnType<typeof syncJobs>) => [j.down.map((x) => x[0]), j.link.map((x) => x.id), j.drop.map((x) => x.id), j.up.map((x) => x.id)];
  it('없는 건 받고(지금 과목 먼저), 여기만 있는 건 올리고, 이미 있으면 잇기만', () => {
    expect(ids(syncJobs([b('a'), b('c')], { b: f('r1'), d: f('r2', false, 'sci'), c: f('r3') }, 'sci'))).toEqual([['d', 'b'], ['c'], [], ['a']]);
  });
  it('다른 기기에서 뺀 답지만 빼고, 목록이 비었다고 지우지는 않음', () => {
    expect(ids(syncJobs([b('a', 'r1')], { a: f('r1', true) }, 'math'))).toEqual([[], [], ['a'], []]);
    expect(ids(syncJobs([b('a', 'r1')], {}, 'math'))).toEqual([[], [], [], ['a']]);
    expect(ids(syncJobs([b('a')], { a: f('r1', true) }, 'math'))).toEqual([[], [], [], ['a']]);
  });
});

describe('따로 받은 목차', () => {
  const seg = { p: 2, x0: 10, x1: 200, y0: 50, y1: 90 };
  const raw = (o: object = {}, g: object = {}) => ({ name: '가짜 교재', groups: [{ id: 'a', part: '', title: '가', sub: '', kind: 'set', items: [{ no: '1', kind: 'choice', ans: '3', segs: [seg], ...o }], ...g }] });
  it('모양이 맞으면 읽고, 다시 실린 문제는 순서에서 뺌', () => {
    const r = readIndex(raw(), 5)!;
    expect([r.name, r.groups[0].items[0].id]).toEqual(['가짜 교재', 'a.1']);
    expect(markQueue('f1', [...r.groups, { ...r.groups[0], id: 'b', kind: 'again' }]).map((x) => x.id)).toEqual(['a']);
  });
  it('정답·자리·번호가 이상하면 통째로 안 씀', () => {
    expect(readIndex(raw({ ans: '6' }), 5)).toBeNull();
    expect(readIndex(raw({ segs: [] }), 5)).toBeNull();
    expect(readIndex(raw(), 1)).toBeNull();
    expect(readIndex({ groups: [raw().groups[0], raw().groups[0]] }, 5)).toBeNull();
    expect(readIndex(null, 5)).toBeNull();
    const q = readIndex(raw({ ans: '3', alt: '5' }), 5)!.groups[0].items[0];
    expect(['3', '5', '4', '35'].map((v) => grade(q, v))).toEqual([true, true, false, false]); // 복수정답은 하나만 골라도 맞음
  });
  it('열쇠가 다르면 받고 같으면 그대로', () => {
    const b = { id: 'f1', name: '', file: '', size: 1, pages: 5, groups: [], at: '', root: 'r' }, f = { name: '', file: '', size: 1, chunks: 1, root: 'r', subject: 'kor' as const, at: '', index: 'k' };
    expect(syncJobs([b], { f1: f }, 'kor').index).toHaveLength(1);
    expect(syncJobs([{ ...b, index: 'k' }], { f1: f }, 'kor').index).toHaveLength(0);
  });
});
