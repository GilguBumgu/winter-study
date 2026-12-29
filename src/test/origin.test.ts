import { describe, expect, it } from 'vitest';
import { createInitialState } from '../storage';
import { rebuildPlan } from '../lib/planner';
import { buildDay } from '../lib/day';

const at = (st: ReturnType<typeof createInitialState>, from: string) => { st.events = []; st.plan.days = {}; st.plan = rebuildPlan(st, from); return st; };
const days = (st: ReturnType<typeof createInitialState>, id: string) => Object.fromEntries(Object.keys(st.plan.days).sort().filter((d) => st.plan.days[d][id]).map((d) => [d, st.plan.days[d][id]]));

describe('Origin → Frame·총론 순서', () => {
  const st = at(createInitialState(), '2026-12-30');
  const O = days(st, 'ksr-origin'), last = Object.keys(O).at(-1)!;
  it('Origin은 일요일만 빼고 매일, 순서대로 1/8 안에 다 듣는다', () => {
    expect(Object.values(O).flat()).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(O['2026-12-30'].slice(0, 2)).toEqual([1, 2]);
    expect(last <= '2027-01-08').toBe(true);
  });
  it('Frame과 총론은 Origin이 끝난 다음부터, 3/24 전에 완강', () => {
    const a = days(st, 'ksr-frame-dokjak'), b = days(st, 'ksr-frame-lit');
    for (const id of ['ksr-frame-dokjak', 'ksr-frame-lit', 'ydj-chongron']) {
      expect(Object.keys(days(st, id))[0] > last, id).toBe(true);
      expect(st.plan.overflow[id], id).toBeUndefined();
    }
    expect(Object.keys(b)[0] >= Object.keys(a).at(-1)!).toBe(true);
    for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) expect((a[d]?.length ?? 0) + (b[d]?.length ?? 0)).toBeLessThanOrEqual(2);
  });
  it('월·수·토 유대종 자리도 Origin 동안은 김승리이고, 블록이 강의 길이만큼 길다', () => {
    const b = buildDay(st, '2027-01-02').find((x) => x.key === 'kor')!;
    expect(b.label).toBe('김승리'); expect(b.lectures.every((l) => l.courseId === 'ksr-origin')).toBe(true);
    expect(b.minutes).toBeGreaterThan(55);
    expect(buildDay(st, '2027-01-23').find((x) => x.key === 'kor')!.label).toBe('유대종');
  });
  it('밀려도 Origin을 다 들은 뒤에 Frame을 시작한다', () => {
    const late = at(createInitialState(), '2027-01-05');
    expect(Object.keys(days(late, 'ksr-frame-dokjak'))[0] > Object.keys(days(late, 'ksr-origin')).at(-1)!).toBe(true);
  });
});
