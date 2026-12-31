import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, normalizeState } from '../storage';
import { applySleep, rangeBack, rangeOf, undoSleep } from '../lib/sleep';
import { buildDay } from '../lib/day';
import { doneSet, rebuildPlan } from '../lib/planner';
import { addDays, eachDay, fromISO } from '../lib/date';
import type { AppState } from '../types';

const at = (d: string, min: number) => fromISO(d).getTime() + min * 60000;
const fresh = (): AppState => createInitialState();
/** 모든 강이 계획에 딱 한 번씩 있는지 */
const all = (s: AppState, from: string) => {
  const xs: string[] = [];
  for (const [d, v] of Object.entries(s.plan.days)) if (d >= from) for (const [c, ns] of Object.entries(v)) for (const n of ns) xs.push(`${c}#${n}`);
  for (const [c, ns] of Object.entries(s.plan.overflow)) for (const n of ns) xs.push(`${c}#${n}`);
  return xs.filter((x) => !/^math-mock/.test(x)).sort();
};
const tidy = (s: AppState, d: string) => {
  const bs = buildDay(s, d);
  for (let i = 1; i < bs.length; i++) expect(bs[i].start, `${d} ${bs[i - 1].label}/${bs[i].label}`).toBeGreaterThanOrEqual(bs[i - 1].end);
  expect(new Set(bs.map((b) => b.key)).size, d).toBe(bs.length);
  for (const [c, ns] of Object.entries(s.plan.days[d] ?? {})) for (const n of ns) expect(bs.some((b) => b.lectures.some((l) => l.courseId === c && l.n === n)), `${d} ${c}#${n}`).toBe(true);
  return bs;
};

describe('잔 시간 읽기', () => {
  it('깬 시각에서 거꾸로, 자정 넘김, 새벽', () => {
    expect(rangeBack(120, '15:00')).toEqual({ start: 780, end: 900 });
    expect(rangeBack(180, '01:30')).toEqual({ start: 1350, end: 1530 });
    expect(rangeOf('13:00', '15:00')).toEqual({ start: 780, end: 900 });
    expect(rangeOf('23:00', '01:30')).toEqual({ start: 1380, end: 1530 });
    expect(rangeOf('00:30', '02:00')).toEqual({ start: 1470, end: 1560 });
    expect(rangeOf('02:00', '13:00')).toEqual({ start: 120, end: 780 });
    expect(rangeOf('23:00', '07:00')).toEqual({ start: -60, end: 420 });
  });
});

describe('잠 기록', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-30T09:00:00+09:00')); });

  it('한 시간 자면 진도는 그대로 뒤로 밀리고 저녁 복습만 줄어든다', () => {
    const s = fresh(), d = '2027-01-08';
    const before = structuredClone(s.plan.days);
    const r = applySleep(s, d, { start: 780, end: 840 }, at(d, 845));
    expect(r.moved).toEqual([]);
    expect(s.plan.days).toEqual(before);
    expect(r.lessReview).toBeGreaterThan(0);
    const bs = tidy(s, d);
    expect(bs.find((b) => b.label === '잠')).toMatchObject({ start: 780, end: 840 });
  });

  it('오래 자면 안 들어가는 강은 다른 날로 가고, 빠지거나 두 번 들어가는 강이 없다', () => {
    for (const d of [...eachDay('2027-01-04', '2027-01-10'), '2026-12-31', '2027-02-05', '2027-02-07', '2027-03-09']) for (const [a, e] of [[600, 780], [780, 1080], [600, 1200], [1100, 1380], [1200, 1500], [120, 900], [-60, 1430]]) {
      const s = fresh();
      s.plan = rebuildPlan(s, d);
      const was = all(s, d);
      const r = applySleep(s, d, { start: a, end: e }, at(d, e + 3));
      expect(all(s, d), `${d} ${a}-${e}`).toEqual(was);
      const bs = tidy(s, d);
      for (const b of bs) if (!b.key.startsWith('ev-')) { expect(b.end, `${d} ${b.label}`).toBeLessThanOrEqual(1440); expect(b.start < e && b.end > Math.max(0, a), `${d} ${b.label} 잠과 겹침`).toBe(false); }
      for (const m of r.moved) expect(m.to === null || m.to > d).toBe(true);
    }
  });

  it('단어·숙제·수학은 끝까지 남기고 뒤 순서부터 넘긴다', () => {
    const s = fresh(), d = '2027-01-09'; // 토요일
    const r = applySleep(s, d, { start: 600, end: 1080 }, at(d, 1080));
    const keys = buildDay(s, d).map((b) => b.key);
    expect(keys).toEqual(expect.arrayContaining(['vocab', 'enghw', 'math1']));
    expect(r.moved.length).toBeGreaterThan(0);
    expect(r.todos.every((t) => t.due === '2027-01-10')).toBe(true); // 러너 등은 일요일
  });

  it('사회부터 미루고, 어제 밀린 과목은 오늘 또 밀지 않는다', () => {
    const run = (d: string, end: number, prev?: string[]) => {
      const s = fresh(); s.plan = rebuildPlan(s, d);
      if (prev) s.sleeps = [{ id: 'z0', date: addDays(d, -1), start: 0, end: 1, pushed: prev }];
      applySleep(s, d, { start: 840, end }, at(d, end)); tidy(s, d);
      return s.sleeps!.at(-1)!.pushed ?? [];
    };
    let one = 0, swapped = 0; const first: string[] = [];
    for (const d of eachDay('2027-01-04', '2027-01-15')) for (const end of [960, 990, 1020, 1050, 1080]) {
      const a = run(d, end);
      if (a.length !== 1) continue;
      one++; first.push(a[0]);
      const b = run(d, end, a); // 어제 같은 과목이 밀렸다면 다른 과목이 대신 밀린다
      if (!b.includes(a[0])) { expect(b.length).toBeGreaterThan(0); swapped++; }
      if (a[0] === 'soc') expect(b, d).not.toContain('soc');
    }
    expect(one).toBeGreaterThan(5);
    expect(swapped / one).toBeGreaterThan(0.7); // 남은 시간에 도저히 안 들어가는 날만 예외
    expect(first).toContain('soc'); // 사회 한 칸이면 되는 날은 국어를 남긴다
  });

  it('깨고 한참 뒤에 적어도 지나간 시간에는 넣지 않는다', () => {
    const s = fresh(), d = '2027-01-08', now = 1140;
    const old = buildDay(s, d);
    applySleep(s, d, { start: 780, end: 900 }, at(d, now));
    const lost = old.filter((b) => b.kind === 'track' && b.start < 900 && b.end > 780);
    expect(lost.length).toBeGreaterThan(0);
    for (const b of tidy(s, d)) { const o = old.find((x) => x.key === b.key); if (o && b.start !== o.start && b.end !== o.end && b.kind !== 'meal') expect(b.start, b.label).toBeGreaterThanOrEqual(now); }
  });

  it('두 번 적고 차례로 취소하면 처음 그대로', () => {
    const s = fresh(), d = '2027-01-06';
    s.plan = rebuildPlan(s, '2027-01-07', d);
    const first = structuredClone(s), day0 = buildDay(s, d);
    applySleep(s, d, { start: 660, end: 960 }, at(d, 960));
    tidy(s, d);
    applySleep(s, d, { start: 1000, end: 1200 }, at(d, 1200));
    expect(tidy(s, d).filter((b) => b.label === '잠')).toHaveLength(2);
    expect(normalizeState(structuredClone(s))!.dayFix).toEqual(s.dayFix);
    undoSleep(s, d); undoSleep(s, d);
    expect(buildDay(s, d)).toEqual(day0);
    expect(s.plan.days).toEqual(first.plan.days);
    expect(s.todos).toEqual(first.todos);
  });

  it('이미 들은 강은 옮기지 않고, 오늘부터 다시 짜도 남은 칸에만 넣는다', () => {
    const s = fresh(), d = '2027-01-08';
    const [cid, ns] = Object.entries(s.plan.days[d]).find(([c]) => c.startsWith('jnb'))!;
    for (const n of ns) s.progress[cid].done[n] = d;
    const r = applySleep(s, d, { start: 600, end: 1260 }, at(d, 1260));
    expect(r.moved.some((m) => m.courseId === cid)).toBe(false);
    expect(ns.every((n) => doneSet(s, cid).has(n))).toBe(true);
    s.plan = rebuildPlan(s, d);
    tidy(s, d);
  });

  it('켜 둔 타이머는 잠든 시각에서 멈춘다', () => {
    const s = fresh(), d = '2027-01-08';
    s.timer = { subject: 'math', runningSince: at(d, 700), accumulatedMs: 0, firstStart: at(d, 700) };
    expect(applySleep(s, d, { start: 780, end: 900 }, at(d, 901)).timerStopped).toBe(true);
    expect(s.timer).toBeNull();
    expect(s.sessions.at(-1)!.minutes).toBe(80);
  });
});
