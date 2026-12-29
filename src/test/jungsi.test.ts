import { describe, expect, it } from 'vitest';
import { CUTS, JYEARS } from '../data/jungsi';
import { MIXED, UNIVS } from '../data/univs';
import { calc, forecast, minus, myValue, points, road, simpleMean, solo, tierOf, withPct } from '../lib/jungsi';
import type { MockScore } from '../types';

const m: MockScore = { id: 'm', name: '고2 학평', date: '2026-10-01', scores: { kor: { grade: 3, pct: 80 }, math: { grade: 2, pct: 90 }, eng: { grade: 2 }, soc: { grade: 3, pct: 80 }, sci: { grade: 2, pct: 90 } } };
const inha = UNIVS[0].jungsi, unit = (id: string, n: string) => CUTS[id].units.find((x) => x.unit === n)!;

describe('정시 계산', () => {
  it('합격선 자료는 아는 대학 것이고 값이 백분위 범위 안이다', () => {
    const ids = new Set([...UNIVS, ...MIXED].map((u) => u.id));
    for (const [id, s] of Object.entries(CUTS)) {
      expect(ids, id).toContain(id);
      expect(s.src.length, id).toBeGreaterThan(0);
      expect(new Set(s.units.map((x) => x.unit)).size, id).toBe(s.units.length);
      for (const x of s.units) for (const y of JYEARS) { const c = x.y[y]?.cut; if (c != null) { expect(c).toBeGreaterThan(50); expect(c).toBeLessThanOrEqual(100); } }
    }
  });
  it('대학 비율대로 더한 합계와 비중 합이 맞는다', () => {
    for (const u of [...UNIVS, ...MIXED]) {
      const c = calc(u.jungsi, m)!;
      expect(c.lines.reduce((n, l) => n + l.w, 0), u.id).toBeCloseTo(100, 5);
      expect(c.total, u.id).toBeGreaterThan(75); expect(c.total, u.id).toBeLessThanOrEqual(100);
    }
  });
  it('대학이 공개한 평균 방식으로 내 점수를 맞춘다', () => {
    expect(myValue(inha, m, 'half')).toBe(85);
    expect(myValue(inha, m, 'one')).toBeCloseTo(260 / 3, 5);
    expect(myValue(inha, m, 'four')).toBe(85);
  });
  it('합격선 차이와 단계', () => {
    const p = points(inha, 'half', unit('inha', '생명공학과'), m).slice(-1);
    expect(p[0].gap).toBeCloseTo(85 - 83.33, 5); expect(p[0].need).toBeCloseTo(83.33, 5);
    expect(points(inha, 'half', unit('inha', '생명공학과'), m, 1).slice(-1)[0].need).toBeCloseTo(84.33, 5);
    expect([3, 0, -0.1, -3, -3.1].map(tierOf)).toEqual(['safe', 'fit', 'try', 'try', 'reach']);
  });
  it('예상 구간은 최근 해에 무게를 두고 자료가 적으면 넓다', () => {
    const f = (ys: [2024 | 2025 | 2026, number][]) => forecast(ys.map(([year, need]) => ({ year, need, cut: need, mine: 0, gap: 0 })))!;
    expect(f([[2024, 80], [2025, 82], [2026, 84]]).mid).toBeCloseTo(82.6, 5);
    expect(f([[2024, 80], [2025, 82], [2026, 84]]).hi).toBeCloseTo(84.6, 5);
    expect(f([[2026, 84]]).hi).toBe(86.5);
    expect(forecast([])).toBeNull();
  });
  it('한 과목으로 메울 점수, 100점으로도 안 되면 null', () => {
    const s = solo(inha, 'half', m, 87);
    expect(s.find((x) => x.key === 'kor')!.to).toBe(86);
    expect(s.find((x) => x.key === 'soc')!.to).toBe(92);
    expect(solo(inha, 'half', m, 99).every((x) => x.to == null)).toBe(true);
  });
  it('가정과 수능까지의 길', () => {
    expect(simpleMean(minus(m, 3))).toBeCloseTo(82, 5);
    expect(withPct(m, { kor: 130 }, 1).scores.kor!.pct).toBe(100);
    const r = road(m, 88, 3);
    expect(r[0].value).toBe(85); expect(r[r.length - 1].value).toBeCloseTo(88, 5);
    expect(r.map((x) => x.label)).toEqual(['지금', '3월 학평', '6월 모평', '8월 모평', '수능']);
  });
});
