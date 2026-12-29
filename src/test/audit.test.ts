import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AFTERSCHOOL } from '../data/seed';
import { eachDay } from '../lib/date';
import { buildDay } from '../lib/day';
import { isCritical, isPlannable, rebuildPlan } from '../lib/planner';
import { createInitialState } from '../storage';

describe('전 강좌 계획 점검(12/30 → 3/23)', () => {
  beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-30T08:00:00+09:00')); });
  afterAll(() => { vi.useRealTimers(); });
  const make = () => { const s = createInitialState(); s.events = AFTERSCHOOL.map((e) => ({ ...e })); s.plan = rebuildPlan(s, '2026-12-30'); return s; };

  it('중복·순서·개강 전 배치 없음, 업로드된 강까지만', () => {
    const s = make();
    for (const c of s.courses.filter(isPlannable)) {
      const at = Object.keys(s.plan.days).sort().flatMap((d) => (s.plan.days[d][c.id] ?? []).map((n) => [d, n] as const));
      const ns = at.map(([, n]) => n);
      expect(ns, c.id).toEqual([...new Set(ns)].sort((a, b) => a - b));
      if (c.openDate) expect(at[0][0] >= c.openDate, c.id).toBe(true);
      if (c.uploads) for (const [d, n] of at) {
        const weeks = Math.floor((Date.parse(d) - Date.parse(c.uploads.from)) / 604800000) + 1;
        expect(n, `${c.id} ${d}`).toBeLessThanOrEqual(weeks * c.uploads.perWeek);
      }
    }
  });
  it('3/24 학평 범위 강은 전부 3/23까지', () => {
    const s = make();
    for (const [id, ns] of Object.entries(s.plan.overflow)) {
      const c = s.courses.find((x) => x.id === id)!;
      expect(ns.filter((n) => isCritical(c, n, s.settings)), id).toEqual([]);
    }
    const stat = s.courses.find((c) => c.id === 'kickoff-stat')!;
    expect([6, 7].map((n) => isCritical(stat, n, s.settings))).toEqual([true, false]);
  });
  it('자정을 넘거나 겹치는 날, 화면에서 빠지는 강이 없다', () => {
    const s = make();
    for (const d of eachDay('2026-12-30', '2027-03-23')) {
      const b = buildDay(s, d);
      b.forEach((x, i) => { expect(x.end, d).toBeLessThanOrEqual(1440); if (i) expect(x.start, `${d} ${x.label}`).toBeGreaterThanOrEqual(b[i - 1].end); });
      expect(b.flatMap((x) => x.lectures).length, d).toBe(Object.values(s.plan.days[d] ?? {}).flat().length);
    }
  });
});
