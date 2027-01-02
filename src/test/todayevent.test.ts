import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../storage';
import { applyInboxItem } from '../lib/inbox';
import { buildDay } from '../lib/day';
import { dropTodayEvent } from '../lib/sleep';
import { AFTERSCHOOL } from '../data/seed';
import type { AppState } from '../types';

const T = '2027-01-02';
const item = { id: 'i1', type: 'today', payload: { events: [{ id: 'd1', title: '저녁 약속', date: T, start: '17:00', end: '22:00' }] } };
const make = (): AppState => {
  const s = createInitialState();
  s.events = AFTERSCHOOL.map((e) => ({ ...e }));
  for (let n = 24; n <= 27; n++) s.progress['jnb-master'].done[n] = n < 27 ? '2027-01-01' : T;
  for (const v of Object.values(s.plan.days)) delete v['jnb-master'];
  s.plan.days[T] = { 'jnb-master': [27, 28, 29, 30], 'kickoff-algebra': [3, 4], 'ajg-real-concept': [1] };
  return s;
};
const key = (s: AppState) => buildDay(s, T).filter((b) => b.start < 1020).map((b) => `${b.key}@${b.start}-${b.end}:${b.lectures.map((l) => l.n)}`);

describe('오늘 갑자기 생긴 저녁 일정', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  for (const now of ['16:55', '18:10']) it(`${now}에 들어와도 지난 칸은 그대로, 저녁 공부만 다른 날로`, () => {
    vi.setSystemTime(new Date(`${T}T${now}:00+09:00`));
    const s = make(), before = key(s), plan0 = structuredClone(s.plan.days[T]);
    applyInboxItem(s, item, T);
    expect(key(s)).toEqual(before);
    const night = buildDay(s, T).filter((b) => b.end > 1020);
    expect(night.map((b) => b.label)).toEqual(['저녁 약속']);
    expect(s.plan.days[T]['jnb-master']).toEqual([27]);
    // 남은 소단원은 한 날에 통째로
    const at = Object.entries(s.plan.days).filter(([d, v]) => d > T && v['jnb-master']?.some((n) => n <= 30));
    expect(at.map(([, v]) => v['jnb-master'])).toEqual([[28, 29, 30]]);
    expect(s.sleeps?.every((l) => l.ev === 'd1')).toBe(true);
    // 같은 일정이 다시 와도 한 번만
    expect(s.events.filter((e) => e.id === 'd1')).toHaveLength(1);
    // 약속이 없어지면 원래대로
    expect(dropTodayEvent(s, 'd1', T)).toBe(true);
    expect(s.plan.days[T]).toEqual(plan0);
    expect(buildDay(s, T).some((b) => b.label === '저녁 약속')).toBe(false);
  });
});
