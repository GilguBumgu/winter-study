import { describe, expect, it } from 'vitest';
import { createInitialState } from '../storage';
import { rebuildPlan } from '../lib/planner';
import { addDays } from '../lib/date';

function spans(sets: number) {
  const st = createInitialState(); st.settings.mathSetsPerDay = sets;
  const plan = rebuildPlan(st, '2026-12-30');
  const f: Record<string, { first: string; last: string; n: number; days: string[] }> = {};
  for (const d of Object.keys(plan.days).sort()) for (const [cid, ns] of Object.entries(plan.days[d])) {
    f[cid] ??= { first: d, last: d, n: 0, days: [] }; f[cid].last = d; f[cid].n += ns.length; f[cid].days.push(d);
  }
  return { f, plan };
}

describe('수학 순서: 본강 → 다음 본강 + 앞 워크북', () => {
  const { f, plan } = spans(2);
  it('워크북은 그 본강을 다 들은 다음 날부터(앞 워크북이 남았으면 그 뒤)', () => {
    expect(f['kickoff-wb-algebra'].first).toBe(addDays(f['kickoff-algebra'].last, 1));
    const own = addDays(f['kickoff-calc1'].last, 1), prev = f['kickoff-wb-algebra'].last;
    expect(f['kickoff-wb-calc1'].first >= own && f['kickoff-wb-calc1'].first >= prev).toBe(true);
    expect([own, prev, addDays(prev, 1)]).toContain(f['kickoff-wb-calc1'].first);
    expect(f['kickoff-wb-stat'].first >= addDays(f['kickoff-stat'].last, 1)).toBe(true);
    expect(f['kickoff-wb-stat'].first >= f['kickoff-wb-calc1'].last).toBe(true);
  });
  it('워크북 대수는 킥오프 미적과, 워크북 미적은 킥오프 확통과, 워크북 확통은 IDEA 대수와 겹친다', () => {
    const overlap = (a: string, b: string) => f[a].days.some((d) => f[b].days.includes(d));
    expect(overlap('kickoff-wb-algebra', 'kickoff-calc1')).toBe(true);
    expect(overlap('kickoff-wb-calc1', 'kickoff-stat')).toBe(true);
    expect(overlap('kickoff-wb-stat', 'idea-algebra')).toBe(true);
  });
  it('실모는 워크북 확통 뒤, IDEA 미적 기간 수·토에만, 하루 1회', () => {
    const m = f['math-mock'];
    expect(m.first > f['kickoff-wb-stat'].last).toBe(true);
    expect(m.last <= f['idea-calc1'].last).toBe(true);
    for (const d of m.days) {
      expect([3, 6]).toContain(new Date(`${d}T12:00:00+09:00`).getDay());
      expect(plan.days[d]['math-mock'].length).toBe(1);
    }
  });
  it('IDEA 확통은 IDEA 미적 뒤, 3/24 전에 끝', () => {
    expect(f['idea-stat'].first >= f['idea-calc1'].last).toBe(true);
    expect(f['idea-stat'].last < '2027-03-24').toBe(true);
    expect(plan.overflow['math-mock']).toBeUndefined();
  });
});
