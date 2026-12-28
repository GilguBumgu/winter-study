import { describe, expect, it } from 'vitest';
import { createInitialState } from '../storage';
import { rebuildPlan } from '../lib/planner';
import { buildDay } from '../lib/day';

const at = (st: ReturnType<typeof createInitialState>, from: string) => { st.events = []; st.plan.days = {}; st.plan = rebuildPlan(st, from); return st; };
const days = (st: ReturnType<typeof createInitialState>, id: string) => Object.fromEntries(Object.keys(st.plan.days).sort().filter((d) => st.plan.days[d][id]).map((d) => [d, st.plan.days[d][id]]));

describe('Origin → Frame·총론 순서', () => {
  const st = at(createInitialState(), '2026-12-29');
  it('강의 길이에 맞춰 1/20까지 끝난다', () => {
    expect(days(st, 'ksr-origin')).toEqual({
      '2026-12-29': [1, 2], '2026-12-30': [3], '2026-12-31': [4], '2027-01-01': [5], '2027-01-02': [6], '2027-01-04': [7],
      '2027-01-06': [8], '2027-01-09': [9, 10], '2027-01-11': [11, 12], '2027-01-13': [13, 14], '2027-01-16': [15], '2027-01-18': [16, 17], '2027-01-20': [18, 19, 20],
    });
  });
  it('Frame은 1/5에 시작하고, 문학은 독작 뒤, 하루 2강까지', () => {
    const a = days(st, 'ksr-frame-dokjak'), b = days(st, 'ksr-frame-lit');
    expect(Object.keys(a)[0]).toBe('2027-01-05');
    expect(Object.keys(b)[0] >= Object.keys(a).at(-1)!).toBe(true);
    for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) expect((a[d]?.length ?? 0) + (b[d]?.length ?? 0)).toBeLessThanOrEqual(2);
    expect(st.plan.overflow['ksr-frame-lit']).toBeUndefined();
  });
  it('언어 총론은 Origin이 끝난 다음부터, 3/24 전에 끝', () => {
    expect(Object.keys(days(st, 'ydj-chongron'))[0]).toBe('2027-01-23');
    expect(st.plan.overflow['ydj-chongron']).toBeUndefined();
  });
  it('월·수·토에는 유대종 자리가 김승리로 보인다', () => {
    const b = buildDay(st, '2027-01-06').find((x) => x.key === 'kor')!;
    expect(b.label).toBe('김승리'); expect(b.lectures).toEqual([{ courseId: 'ksr-origin', n: 8 }]);
    expect(buildDay(st, '2027-01-23').find((x) => x.key === 'kor')!.label).toBe('유대종');
  });
  it('밀려도 Frame 시작은 그대로이고 Origin만 월·수·토로 늘어난다', () => {
    const late = at(createInitialState(), '2027-01-05');
    expect(Object.keys(days(late, 'ksr-frame-dokjak'))[0]).toBe('2027-01-05');
    for (const d of Object.keys(days(late, 'ksr-origin'))) expect([1, 3, 6]).toContain(new Date(`${d}T12:00:00+09:00`).getDay());
    const kb = Object.keys(days(late, 'ksr-origin')).at(-1)!;
    expect(Object.keys(days(late, 'ydj-chongron'))[0] > kb).toBe(true);
  });
  it('강기본은 계획에서 빠진다', () => expect(days(st, 'kmc-gangibon')).toEqual({}));
});
