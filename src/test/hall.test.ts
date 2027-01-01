import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { HALL_MEALS, PERIODS } from '../lib/hall';
import { buildDay } from '../lib/day';
import { applySleep } from '../lib/sleep';
import { expectedFinish, rebuildPlan } from '../lib/planner';
import { dayType, isFullDay, isHallDay, isListDay } from '../lib/schedule';
import { eachDay, fromISO, weekday } from '../lib/date';
import type { AppState } from '../types';

/** 독서실을 모르던 저장 데이터 → 새 버전 */
const old = (): AppState => {
  const s = createInitialState();
  s.patches = s.patches!.filter((p) => p !== 'hall-0102');
  delete s.settings.hallFrom;
  s.blockMoves = { '2026-12-31': { math1: 700 }, '2027-01-05': { math1: 700 } };
  return s;
};
const slotOf = (a: number, e: number) => PERIODS.some((p) => a >= p.start && e <= p.end);

describe('독서실 시간표(1/2부터)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T18:30:00+09:00')); });

  it('1/1까지의 계획은 그대로 둔다', () => {
    const a = old(), b = normalizeState(structuredClone(a))!;
    for (const d of ['2026-12-30', '2026-12-31', '2027-01-01']) { expect(b.plan.days[d], d).toEqual(a.plan.days[d]); expect(isHallDay(d, b.settings) || isListDay(d)).toBe(false); }
    expect(b.blockMoves).toEqual({ '2026-12-31': { math1: 700 } });
  });

  it('모든 공부가 교시 안에 들어가고, 배정된 강은 제 과목 칸에 있다', () => {
    const s = normalizeState(old())!, by = new Map(s.courses.map((c) => [c.id, c]));
    let n = 0;
    for (const d of eachDay('2027-01-02', '2027-03-23')) {
      if (!isHallDay(d, s.settings)) continue;
      n++;
      const bs = buildDay(s, d);
      for (let i = 1; i < bs.length; i++) expect(bs[i].start, `${d} ${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
      expect(new Set(bs.map((b) => b.key)).size, d).toBe(bs.length);
      for (const b of bs) if (b.kind === 'track' || b.kind === 'task') expect(slotOf(b.start, b.end), `${d} ${b.label} ${b.start}-${b.end}`).toBe(true);
      expect(bs.find((b) => b.kind === 'track' || b.kind === 'task')!.key, `${d} 단어부터`).toBe('vocab');
      if (isFullDay(dayType(d))) expect(bs.some((b) => b.key.startsWith('vocab') && b.split), `${d} 쪼개짐`).toBe(false);
      if ([1, 3, 6].includes(weekday(d))) expect(bs.some((b) => b.key === 'enghw'), d).toBe(true);
      for (const b of bs) for (const l of b.lectures) expect(by.get(l.courseId)!.track!.slice(0, 3), `${d} ${b.label} ${l.courseId}`).toBe(b.track!.slice(0, 3));
      for (const [c, ns] of Object.entries(s.plan.days[d] ?? {})) for (const x of ns) expect(bs.some((b) => b.lectures.some((l) => l.courseId === c && l.n === x)), `${d} ${c}#${x}`).toBe(true);
    }
    expect(n).toBeGreaterThan(60);
    for (const id of ['ksr-frame-lit', 'ydj-chongron', 'ajg-real-concept', 'jnb-master', 'idea-calc1']) expect(expectedFinish(s, id)! < '2027-03-15', id).toBe(true);
  });

  it('다음 주 월~금은 점심 뒤부터', () => {
    const s = normalizeState(old())!;
    for (const d of eachDay('2027-01-04', '2027-01-08')) {
      const bs = buildDay(s, d);
      expect(bs.map((b) => b.label).slice(0, 2)).toEqual(['방과후 배구', '점심']);
      expect(bs[2], d).toMatchObject({ key: 'vocab', start: HALL_MEALS[0].end });
      expect(bs[3], d).toMatchObject({ key: 'math1' });
    }
    expect(buildDay(s, '2027-01-11')[0].start).toBe(480);
  });

  it('일요일은 식사·시각 채우기 없이 할 일만, 밀린 강의는 있을 때만', () => {
    const s = normalizeState(old())!;
    for (const d of eachDay('2027-01-03', '2027-03-21')) if (weekday(d) === 0) {
      const bs = buildDay(s, d);
      expect(isListDay(d)).toBe(true);
      expect(bs.some((b) => b.kind === 'meal' || b.label === '단어 다시 보기'), d).toBe(false);
      expect(bs[0].key, d).toBe('vocab');
      expect(bs.some((b) => b.kind === 'catchup'), d).toBe(Object.keys(s.plan.days[d] ?? {}).length > 0);
    }
  });

  it('자고 일어나도 남은 교시 안에만 다시 넣고, 강이 사라지지 않는다', () => {
    for (const d of ['2027-01-02', '2027-01-05', '2027-01-13', '2027-01-26', '2027-02-23', '2027-03-04']) for (const [a, e] of [[800, 910], [840, 1080], [600, 850], [1000, 1130], [1230, 1300]]) {
      const s = normalizeState(old())!; s.plan = rebuildPlan(s, d);
      for (const k of Object.keys(s.plan.days)) if (k < d) delete s.plan.days[k];
      const count = (x: AppState) => Object.values(x.plan.days).flatMap((v) => Object.entries(v).flatMap(([c, ns]) => ns.map((n) => `${c}#${n}`))).concat(Object.entries(x.plan.overflow).flatMap(([c, ns]) => ns.map((n) => `${c}#${n}`))).filter((x) => !x.startsWith('math-mock')).sort();
      const was = count(s);
      applySleep(s, d, { start: a, end: e }, fromISO(d).getTime() + e * 60000);
      expect(count(s), `${d} ${a}`).toEqual(was);
      const bs = buildDay(s, d);
      for (let i = 1; i < bs.length; i++) expect(bs[i].start, `${d} ${a} ${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
      for (const b of bs) if ((b.kind === 'track' || b.kind === 'task') && b.start >= e) expect(slotOf(b.start, b.end), `${d} ${a} ${b.label} ${b.start}-${b.end}`).toBe(true);
    }
  });

  it('독서실을 그만두면 예전 시간표로', () => {
    const s = normalizeState(old())!;
    s.settings.hallTo = '2027-01-31';
    expect(buildDay(s, '2027-02-02').some((b) => b.period)).toBe(false);
    expect(buildDay(s, '2027-01-30').some((b) => b.period)).toBe(true);
  });
});
