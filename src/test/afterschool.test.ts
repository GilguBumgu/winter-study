import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { AFTERSCHOOL } from '../data/seed';
import { rebuildPlan } from '../lib/planner';
import { buildDay } from '../lib/day';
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
    for (const k of ['vocab', 'math1', 'math2', 'kor', 'sci', 'soc']) expect(bs.some((b) => b.key === k), `${d} ${k}`).toBe(true);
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

  it('10:45–12:35 수업: 겹치는 블록 없이 밤 11시 전에 끝난다', () => check(normalizeState(old())!));

  it('먼저 넣었던 시각은 고치고, 직접 바꾼 시각은 둔다', () => {
    const s = normalizeState(old())!;
    s.patches = s.patches!.filter((p) => p !== 'afterschool-time');
    for (const e of s.events) { e.start = '10:30'; e.end = '13:20'; }
    s.events[1].start = '09:00';
    const r = normalizeState(s)!;
    expect(r.events.map((e) => `${e.start}-${e.end}`)).toEqual(['10:15-13:05', '09:00-13:20', '10:15-13:05', '10:15-13:05', '10:15-13:05']);
  });

  it('1·2교시로 바꿔도 맞춰진다', () => {
    const s = normalizeState(old())!;
    for (const e of s.events) { e.start = '08:30'; e.end = '11:20'; }
    s.plan = rebuildPlan(s, '2026-12-30');
    check(s);
  });
});
