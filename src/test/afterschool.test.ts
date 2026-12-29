import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { AFTERSCHOOL } from '../data/seed';
import { rebuildPlan } from '../lib/planner';
import { buildDay } from '../lib/day';
import { eachDay, weekday } from '../lib/date';
import type { AppState } from '../types';

const DAYS = AFTERSCHOOL.map((e) => e.date);
/** 방과후를 모르던 저장 데이터 */
const old = (): AppState => {
  const s = createInitialState();
  s.patches = s.patches!.filter((p) => p !== 'afterschool-0104');
  s.plan = rebuildPlan(s, '2026-12-30', '2026-12-29');
  return s;
};
const check = (s: AppState) => {
  for (const d of DAYS) {
    const bs = buildDay(s, d);
    for (let i = 1; i < bs.length; i++) expect(bs[i].start, `${d} ${bs[i - 1].label}/${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
    const study = bs.filter((b) => !['meal', 'event', 'coach'].includes(b.kind));
    expect(Math.max(...study.map((b) => b.end)), d).toBeLessThanOrEqual(23 * 60);
    for (const k of ['vocab', 'math1', 'kor', 'sci', 'soc']) expect(bs.some((b) => b.key === k), `${d} ${k}`).toBe(true);
  }
};

describe('1주차 방과후', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-29T10:30:00+09:00')); });

  it('저장된 데이터에 한 번만 들어가고, 강의 배치는 그대로다', () => {
    const before = old();
    const s = normalizeState(structuredClone(before))!;
    expect(s.events.filter((e) => e.series === 'afterschool-w1')).toHaveLength(5);
    for (const d of DAYS) expect(s.plan.days[d], d).toEqual(before.plan.days[d]);
    s.events = [];
    expect(normalizeState(s)!.events).toHaveLength(0); // 지우면 되살아나지 않음
  });

  it('10:00–12:00: 겹치는 블록 없이 밤 11시 전에 끝난다', () => check(normalizeState(old())!));
});

describe('12/29 기준 변경', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-29T19:30:00+09:00')); });
  const upgraded = () => {
    const s = createInitialState();
    s.patches = s.patches!.filter((p) => p !== 'kickoff-unit-1229');
    s.courses.push({ id: 'kmc-gangibon', subject: 'kor', teacher: '강민철', name: '강기본', platform: 'mega', totalLectures: null, released: true, skip: true });
    s.progress['kmc-gangibon'] = { done: { 1: '2026-12-22' } };
    s.plan.days['2026-12-22'] = { 'kmc-gangibon': [1] };
    s.events = AFTERSCHOOL.map((e) => ({ ...e, start: '10:15', end: '13:05' }));
    return normalizeState(s)!;
  };

  it('방과후 시각이 바뀌고 강기본은 사라진다', () => {
    const s = upgraded();
    expect(s.events.map((e) => `${e.start}-${e.end}`)).toEqual(Array(5).fill('10:00-12:00'));
    expect(JSON.stringify([s.courses, s.progress, s.plan, s.baseline])).not.toContain('gangibon');
  });

  it('킥오프는 하루에 개념 1강 + 바로 뒤 문풀 강까지만', () => {
    const s = upgraded();
    for (const [d, v] of Object.entries(s.plan.days)) if (d > '2026-12-29') for (const c of s.courses.filter((x) => x.setMinutes)) {
      const ns = v[c.id];
      if (!ns) continue;
      expect(ns.filter((n) => !c.probLectures!.includes(n)).length, `${d} ${c.id} ${ns}`).toBeLessThanOrEqual(1);
      if (ns.length > 1) expect(ns).toEqual([ns[0], ns[0] + 1]);
    }
  });

  it('러너는 토·일에만, 워크북 칸은 대수 본강이 끝난 다음 날부터', () => {
    const s = upgraded();
    const last = Object.keys(s.plan.days).filter((d) => s.plan.days[d]['kickoff-algebra']).sort().at(-1)!;
    for (const d of eachDay('2026-12-30', '2027-02-02')) {
      const bs = buildDay(s, d);
      expect(bs.some((b) => b.key === 'runner'), d).toBe([0, 6].includes(weekday(d)));
      if (d <= last) expect(bs.some((b) => b.key === 'mathwb'), d).toBe(false);
      for (let i = 1; i < bs.length; i++) expect(bs[i].start, `${d} ${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
    }
  });
});
