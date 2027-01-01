import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../storage';
import { applyLessons, lessonEvents } from '../lib/lessons';
import { applySleep } from '../lib/sleep';
import { buildDay } from '../lib/day';
import { homeworkPlan, isHallDay } from '../lib/schedule';
import { eachDay, fromISO } from '../lib/date';
import type { ExtraLesson } from '../lib/academy';
import type { AppState } from '../types';

const T = '2027-01-01';
const x = (d: string, at: string | null, dur = 100, k = 'extra'): ExtraLesson => ({ d, at, dur, k });
const withLessons = (...extras: ExtraLesson[]): AppState => { const s = createInitialState(); applyLessons(s, { extras }, 1, T); return s; };
const hw = (s: AppState, d: string) => buildDay(s, d).filter((b) => b.key.startsWith('enghw'));

describe('영어 보강 반영', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-01T18:00:00+09:00')); });

  it('보강이 없으면 아무것도 바꾸지 않고, 요일 기본 숙제 날과 규칙이 같다', () => {
    const s = createInitialState(), was = structuredClone(s);
    expect(applyLessons(s, { extras: [] }, 1, T)).toBeNull();
    expect(applyLessons(s, { assignments: [] }, 2, T)).toBeNull(); // 시간표를 안 주는 응답
    expect(s).toEqual(was);
    // 결과가 같은 보강(정규와 같은 시각)은 무시
    expect(lessonEvents({ extras: [x('2027-01-12', '22:00', 100, 'normal')] }, T)).toEqual([]);
  });

  it('하루에 수업이 두 번이면 숙제가 두 수업 사이에 들어간다', () => {
    for (const at of ['10:00', '14:00', '15:20', '17:00', '19:00']) {
      const s = withLessons(x('2027-01-12', at)), bs = buildDay(s, '2027-01-12'), ls = bs.filter((b) => b.kind === 'coach');
      expect(ls, at).toHaveLength(2);
      const mid = hw(s, '2027-01-12');
      expect(mid, at).toHaveLength(1);
      expect(mid[0].start, at).toBeGreaterThanOrEqual(ls[0].end);
      expect(mid[0].end, at).toBeLessThanOrEqual(ls[1].start);
      expect(mid[0].minutes, at).toBeGreaterThanOrEqual(70);
    }
  });

  it('일요일 목록에서도 두 수업 사이에 놓인다', () => {
    const s = withLessons(x('2027-01-17', '18:00'));
    const keys = buildDay(s, '2027-01-17').filter((b) => b.kind === 'coach' || b.key.startsWith('enghw')).map((b) => b.label);
    expect(keys).toEqual(['영어 코칭', '영어 숙제', '영어 보강']);
  });

  it('이틀 연속 수업이면 그날 수업 전에, 아니면 전날에 숙제', () => {
    const s = withLessons(x('2027-01-20', '19:00')); // 화 22시 → 수 19시 → 목 22시
    expect(hw(s, '2027-01-19')).toHaveLength(0);
    expect(hw(s, '2027-01-20')[0].end).toBeLessThanOrEqual(19 * 60);
    expect(hw(s, '2027-01-21')[0].end).toBeLessThanOrEqual(22 * 60);
    const f = withLessons(x('2027-01-22', '18:20')); // 금 보강 → 일 코칭: 토요일 숙제 그대로
    expect(hw(f, '2027-01-23')).toHaveLength(1);
  });

  it('결강·휴무면 코칭과 전날 숙제가 빠진다', () => {
    const s = withLessons(x('2027-01-26', null, 0, 'cancel'));
    expect(buildDay(s, '2027-01-26').some((b) => b.kind === 'coach')).toBe(false);
    expect(hw(s, '2027-01-25')).toHaveLength(0);
    const c = createInitialState();
    applyLessons(c, { extras: [], events: [{ kind: 'closed', start: '2027-01-26', end: '2027-01-28' }] }, 1, T);
    expect(c.events.filter((e) => e.lesson).map((e) => e.date)).toEqual(['2027-01-26', '2027-01-28']);
  });

  it('보강 날도 칸이 겹치거나 강이 빠지지 않고, 단어부터 시작한다', () => {
    const at = ['08:00', '10:00', '13:20', '15:20', '17:00', '18:20', '20:20'];
    const days = [...eachDay('2027-01-04', '2027-02-02')].filter((_, i) => i % 3 === 0);
    const s = withLessons(...days.map((d, i) => x(d, at[i % at.length])));
    for (const d of eachDay('2027-01-02', '2027-02-27')) {
      const bs = buildDay(s, d);
      if (isHallDay(d, s.settings)) {
        for (let i = 1; i < bs.length; i++) if (bs[i].kind !== 'coach' && bs[i - 1].kind !== 'event') expect(bs[i].start, `${d} ${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
        expect(bs.find((b) => b.kind === 'track' || b.kind === 'task')!.key, d).toBe('vocab');
        expect(bs.some((b) => b.key.startsWith('vocab') && b.split), `${d} 쪼개짐`).toBe(false);
      }
      expect(new Set(bs.map((b) => b.key)).size, d).toBe(bs.length);
      for (const [c, ns] of Object.entries(s.plan.days[d] ?? {})) for (const n of ns) expect(bs.some((b) => b.lectures.some((l) => l.courseId === c && l.n === n)), `${d} ${c}#${n}`).toBe(true);
      for (const w of homeworkPlan(d, s.events) ?? []) if (w.by != null && w.by - (w.after ?? 0) > 150 && w.by > 700) expect(hw(s, d).some((b) => (isHallDay(d, s.settings) ? b.end : b.start) <= w.by!), `${d} 숙제`).toBe(true);
    }
    const all = (v: AppState) => Object.values(v.plan.days).flatMap((p) => Object.entries(p).flatMap(([c, ns]) => ns.map((n) => `${c}#${n}`))).concat(Object.entries(v.plan.overflow).flatMap(([c, ns]) => ns.map((n) => `${c}#${n}`))).filter((k) => !k.startsWith('math-mock')).sort();
    expect(new Set(all(s)).size).toBe(all(s).length);
    expect([...new Set(all(s))]).toEqual([...new Set(all(withLessons(x('2027-02-20', '10:00'))))]);
  });

  it('시간표에서 빠진 보강은 없애고, 지난 것과 다른 일정은 남긴다. 옛 자료로는 되돌리지 않는다', () => {
    const s = withLessons(x('2027-01-12', '14:00'));
    const other = s.events.filter((e) => !e.lesson).length;
    expect(applyLessons(s, { extras: [] }, 1, T)).toBeNull();
    expect(applyLessons(s, { extras: [] }, 2, T)).toContain('빠짐');
    expect(s.events).toHaveLength(other);
    const p = withLessons(x('2027-01-12', '14:00'));
    applyLessons(p, { extras: [] }, 2, '2027-01-13');
    expect(p.events.some((e) => e.lesson)).toBe(true);
  });

  it('낮잠 뒤에도 숙제는 다음 수업 전에 끝난다', () => {
    const s = withLessons(x('2027-01-12', '14:00')), d = '2027-01-12';
    applySleep(s, d, { start: 950, end: 1050 }, fromISO(d).getTime() + 1050 * 60000);
    const h = hw(s, d)[0];
    expect(h.start).toBeGreaterThanOrEqual(1050);
    expect(h.end).toBeLessThanOrEqual(1320);
  });
});
