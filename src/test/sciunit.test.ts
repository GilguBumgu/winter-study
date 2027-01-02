import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { buildDay } from '../lib/day';
import { applySleep } from '../lib/sleep';
import { isHallDay } from '../lib/schedule';
import { AFTERSCHOOL } from '../data/seed';
import { eachDay, fromISO, weekday } from '../lib/date';
import type { AppState } from '../types';

const T = '2027-01-02';
/** 소단원이 중간에서 끊겨 있던 저장 데이터 → 새 버전 */
const upgraded = (): AppState => {
  const s = createInitialState();
  s.patches = s.patches!.filter((p) => p !== 'sci-unit-0102');
  for (let n = 24; n <= 26; n++) s.progress['jnb-master'].done[n] = '2027-01-01';
  s.events = AFTERSCHOOL.map((e) => ({ ...e }));
  s.plan.days = { [T]: { 'jnb-master': [27, 28], 'kickoff-algebra': [7, 8], 'ajg-real-concept': [3] } };
  return normalizeState(s)!;
};
const probs = () => createInitialState().courses.find((c) => c.id === 'jnb-master')!.probLectures!;
const unitOk = (ns: number[]) => { const p = probs(), last = ns.at(-1)!; return (last === 80 || p.includes(last)) && ns.slice(0, -1).every((n) => !p.includes(n)) && (ns[0] === 24 || ns[0] === 1 || p.includes(ns[0] - 1)); };
const sciRows = (s: AppState, d: string) => buildDay(s, d).filter((b) => /^sci/.test(b.key));

describe('통합과학 소단원 한 세트', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-02T15:30:00+09:00')); });

  it('오늘 27·28강에서 끊긴 것을 29강과 문제편(30강)까지 이어 붙인다', () => {
    const s = upgraded();
    expect(s.plan.days[T]['jnb-master']).toEqual([27, 28, 29, 30]);
    const rows = sciRows(s, T);
    expect(rows.filter((b) => !b.key.startsWith('sciprob')).flatMap((b) => b.lectures.map((x) => x.n))).toEqual([27, 28, 29]);
    expect(rows.find((b) => b.key === 'sciprob')!.lectures.map((x) => x.n)).toEqual([30]);
  });

  it('과학이 있는 날은 늘 소단원 하나 전체, 개념과 문제편 사이에 다른 공부가 없다', () => {
    const s = upgraded();
    let n = 0;
    for (const d of eachDay('2027-01-02', '2027-02-02')) {
      const ns = s.plan.days[d]?.['jnb-master'];
      if (!ns) continue;
      n++;
      expect(unitOk(ns), `${d} ${ns}`).toBe(true);
      if (!isHallDay(d, s.settings)) continue;
      const bs = buildDay(s, d).filter((b) => b.kind !== 'meal'), idx = bs.map((b, i) => (/^sci/.test(b.key) ? i : -1)).filter((i) => i >= 0);
      expect(idx.at(-1)! - idx[0], `${d} 사이에 낀 과목`).toBe(idx.length - 1);
      expect(bs[idx.at(-1)!].key.startsWith('sciprob'), d).toBe(true);
    }
    expect(n).toBeGreaterThan(14);
    expect(s.plan.overflow['jnb-master']).toBeUndefined();
  });

  it('러너는 일요일에만', () => {
    const s = upgraded();
    for (const d of eachDay('2027-01-02', '2027-03-21')) if (buildDay(s, d).some((b) => b.key === 'runner' || b.label.includes('러너'))) expect(weekday(d), d).toBe(0);
    expect(buildDay(s, '2027-01-03').some((b) => b.key === 'runner')).toBe(true);
  });

  it('낮잠으로 과학이 안 들어가면 소단원째 다른 날로 가고, 들어가면 이어져 있다', () => {
    for (const [a, e] of [[800, 900], [1100, 1180], [1000, 1250], [900, 1230]]) for (const d of [T, '2027-01-12', '2027-01-13']) {
      const s = upgraded();
      for (const k of Object.keys(s.plan.days)) if (k < d) delete s.plan.days[k];
      const was = s.plan.days[d]['jnb-master'];
      applySleep(s, d, { start: a, end: e }, fromISO(d).getTime() + e * 60000);
      const now = s.plan.days[d]?.['jnb-master'];
      const shown = sciRows(s, d).flatMap((b) => b.lectures.map((x) => x.n));
      expect([...(now ?? [])].sort(), `${d} ${a}-${e}`).toEqual([...shown].sort());
      const at = Object.entries(s.plan.days).filter(([, v]) => was.some((n) => v['jnb-master']?.includes(n)));
      expect(at.flatMap(([, v]) => v['jnb-master'].filter((n) => was.includes(n))).sort(), `${d} ${a}-${e}`).toEqual([...was].sort());
    }
  });
});
