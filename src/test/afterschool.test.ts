import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { AFTERSCHOOL } from '../data/seed';
import { rebuildPlan } from '../lib/planner';
import { buildDay } from '../lib/day';
import { isHallDay } from '../lib/schedule';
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
    expect(Math.max(...study.map((b) => b.end)), d).toBeLessThanOrEqual(24 * 60);
    for (const k of ['vocab', 'math1', 'sci', ...(bs.some((b) => b.key.startsWith('math1~') && b.minutes >= 100) ? [] : ['kor']), ...(bs.some((b) => b.key === 'enghw') ? [] : ['soc'])]) expect(bs.some((b) => b.key === k), `${d} ${k}`).toBe(true);
  }
};

describe('1주차 방과후', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-29T10:30:00+09:00')); });

  it('저장된 데이터에 한 번만 들어가고, 강의 배치는 그대로다', () => {
    const before = old();
    const s = normalizeState(structuredClone(before))!;
    expect(s.events.filter((e) => e.series === 'afterschool-w1')).toHaveLength(5);
    const noKor = (v: Record<string, number[]>) => Object.fromEntries(Object.entries(v).filter(([id]) => !/^(ksr|ydj|ajg)/.test(id))); // 국어·사회는 그날 여유 시간에 따라 달라짐
    for (const d of DAYS) expect(noKor(s.plan.days[d]), d).toEqual(noKor(before.plan.days[d]));
    s.events = [];
    expect(normalizeState(s)!.events).toHaveLength(0); // 지우면 되살아나지 않음
  });

  it('10:45–12:35: 겹치는 블록 없이 밤 12시 전에 끝난다', () => check(normalizeState(old())!));
});

describe('12/29 기준 변경', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-29T19:30:00+09:00')); });
  const upgraded = () => {
    const s = createInitialState();
    s.patches = s.patches!.filter((p) => !['kickoff-unit-1229', 'day-10-24'].includes(p));
    s.courses.push({ id: 'kmc-gangibon', subject: 'kor', teacher: '강민철', name: '강기본', platform: 'mega', totalLectures: null, released: true, skip: true });
    s.progress['kmc-gangibon'] = { done: { 1: '2026-12-22' } };
    s.plan.days['2026-12-22'] = { 'kmc-gangibon': [1] };
    s.events = AFTERSCHOOL.map((e) => ({ ...e, start: '10:00', end: '12:00' }));
    s.settings.startTime = '08:30';
    return normalizeState(s)!;
  };

  it('방과후 시각이 바뀌고 강기본은 사라진다', () => {
    const s = upgraded();
    expect(s.events.map((e) => `${e.start}-${e.end}`)).toEqual(Array(5).fill('10:45-12:35'));
    expect(JSON.stringify([s.courses, s.progress, s.plan, s.baseline])).not.toContain('gangibon');
  });

  it('킥오프는 한 번에 소단원 하나를 끝까지: 개념이 2강이어도 나누지 않는다', () => {
    const s = upgraded();
    const units = (id: string) => Object.entries(s.plan.days).filter(([d, v]) => d > '2026-12-29' && v[id]).sort().map(([, v]) => v[id].join(','));
    expect(units('kickoff-algebra').slice(-6)).toEqual(['11,12,13', '14,15', '16,17', '18,19', '20,21', '22']);
    expect(units('kickoff-calc1')).toEqual(['1,2,3', '4,5', '6,7', '8,9', '10,11', '12,13', '14,15', '16,17', '18,19']);
    expect(units('kickoff-stat')).toHaveLength(8);
  });

  it('3강짜리 소단원이 방과후·코칭 있는 날에 걸려도 밤 10시 전에 끝난다', () => {
    const s = upgraded();
    s.plan.days['2027-01-05'] = { ...s.plan.days['2027-01-05'], 'kickoff-algebra': [11, 12, 13] };
    const bs = buildDay(s, '2027-01-05');
    expect(bs.filter((b) => b.kind === 'track').every((b) => b.end <= 22 * 60)).toBe(true);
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

  it('하루 공부는 10시(독서실은 8시)에 시작해 밤 12시(독서실은 10시)에 끝나고, 평일 코칭 전에 진도가 끝난다', () => {
    const s = upgraded();
    expect(s.settings.startTime).toBe('10:00');
    for (const d of eachDay('2026-12-30', '2027-02-02')) {
      const bs = buildDay(s, d);
      expect(bs[0].start, d).toBe(s.events.some((e) => e.date === d) ? 645 : isHallDay(d, s.settings) ? 480 : 600);
      expect(bs.at(-1)!.end, d).toBeLessThanOrEqual(1440);
      const last = bs.filter((b) => b.key !== 'coach').at(-1)!.end;
      if (isHallDay(d, s.settings)) expect(last, d).toBeLessThanOrEqual(1320);
      if (weekday(d)) expect(bs.at(-1)!.end, d).toBeGreaterThan(isHallDay(d, s.settings) ? 1300 : 1425); // 밤 12시까지 채워져 있다
      const evening = bs.filter((b) => b.start >= 1200);
      for (let i = 1; i < evening.length; i++) expect(evening[i].start - evening[i - 1].end, `${d} ${evening[i].label}`).toBeLessThanOrEqual(isHallDay(d, s.settings) ? 20 : 14); // 독서실은 쉬는 시간 20분
      const coach = bs.find((b) => b.key === 'coach');
      if (coach && weekday(d)) expect(bs.filter((b) => b.kind === 'track').every((b) => b.end <= coach.start), d).toBe(true);
      expect(bs.filter((b) => b.kind === 'meal').length, d).toBe(weekday(d) ? 2 : 0);
    }
  });

  it('12/29까지의 계획·일정만 지우고 기록은 남긴다', () => {
    vi.setSystemTime(new Date('2026-12-30T09:00:00+09:00'));
    const s = createInitialState();
    s.patches = s.patches!.filter((p) => p !== 'clear-1229');
    s.plan.days['2026-12-23'] = { 'jnb-master': [20] };
    s.plan.days['2026-12-29'] = { 'ksr-origin': [1, 2] };
    s.plan.days['2026-12-30'] = { 'ksr-origin': [3, 4] };
    s.blockMoves['2026-12-28'] = { math1: 600 };
    s.blockDone['2026-12-27'] = { mock: true };
    s.events = [{ id: 'a', date: '2026-12-24', title: '지난 일정' }, { id: 'b', date: '2026-12-28', endDate: '2027-01-02', title: '걸친 일정', busy: false }];
    s.sessions = [{ id: 'x', subject: 'math', date: '2026-12-22', start: 1, minutes: 60 }];
    s.progress['ksr-origin'].done = {};
    s.progress['jnb-master'].done[20] = '2026-12-23';
    const r = normalizeState(s)!;
    expect(Object.keys(r.plan.days).sort()[0]).toBe('2026-12-30');
    expect(r.plan.days['2026-12-30']['ksr-origin'].slice(0, 2)).toEqual([1, 2]); // 못 들은 강부터 순서대로
    expect(r.blockMoves).toEqual({});
    expect(r.events.map((e) => e.id)).toEqual(['b']);
    expect(r.sessions).toHaveLength(1);
    expect(r.blockDone['2026-12-27'].mock).toBe(true);
    expect(r.progress['jnb-master'].done[20]).toBe('2026-12-23');
  });

  it('취소한 강좌(이것이 시작이다)는 저장된 상태에서도 빠진다', () => {
    const s = createInitialState();
    s.patches = s.patches!.filter((p) => p !== 'drop-ajg-start-1230');
    s.courses.push({ id: 'ajg-start', subject: 'soc', teacher: '어준규&이기상', name: '시작이다', platform: 'mega', totalLectures: null, released: true });
    s.progress['ajg-start'] = { done: {}, sitePercent: 7 };
    const r = normalizeState(s)!;
    expect(JSON.stringify([r.courses, r.progress, r.plan])).not.toContain('ajg-start');
    expect(r.courses.some((c) => c.id === 'ajg-real-concept')).toBe(true);
  });
});
