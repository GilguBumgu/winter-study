import { describe, expect, it } from 'vitest';
import { createInitialState } from '../storage';
import { rebuildPlan, overdueItems } from '../lib/planner';
import { draftReview, scoreOf, verdict } from '../lib/review';
import { addDays } from '../lib/date';

describe('오늘 공부 마무리', () => {
  it('점수: 계획 강 60% + 목표 시간 40%', () => {
    expect(scoreOf(4, 4, 600, 600)).toBe(100);
    expect(scoreOf(2, 4, 300, 600)).toBe(50);
    expect(scoreOf(0, 0, 300, 600)).toBe(50);
    expect(verdict(92).word).toBe('아주 좋음');
  });

  it('못 들은 강은 내일 이후로 다시 배치되고, 밀린 강으로 남지 않는다', () => {
    const st = createInitialState();
    const today = '2026-12-30';
    st.plan = rebuildPlan(st, today);
    const todayPlan = st.plan.days[today];
    const entries = Object.entries(todayPlan);
    expect(entries.length).toBeGreaterThan(0);
    // 첫 강좌의 첫 강만 듣고 나머지는 못 들음
    const [cid, ns] = entries[0];
    (st.progress[cid] ??= { done: {} }).done[ns[0]] = today;
    const { review, plan } = draftReview(st, today, new Date('2026-12-30T22:00:00+09:00').getTime());
    const total = entries.reduce((a, [, v]) => a + v.length, 0);
    expect(review.planned).toBe(total);
    expect(review.done).toBe(1);
    expect(review.moved.length).toBe(total - 1);
    for (const m of review.moved) expect(m.to == null || m.to >= addDays(today, 1)).toBe(true);
    // 오늘 기록은 그대로
    expect(plan.days[today]).toEqual(todayPlan);
    // 다음 날 보면 밀린 강 없음(다시 배치됨)
    const next = { ...st, plan };
    expect(overdueItems(next, addDays(today, 1)).filter((o) => o.date === today && review.moved.some((m) => m.to && m.courseId === o.courseId && m.n === o.n))).toEqual([]);
  });
});

import { applyAway, startTimer as st2 } from '../lib/actions';
import { createInitialState as cis } from '../storage';
describe('단어 외우기 타이머', () => {
  it('화면을 오래 떠나도 멈추지 않는다', () => {
    const d = cis(); const t0 = Date.parse('2026-12-22T19:00:00+09:00');
    st2(d, 'eng', t0, { words: true, memo: '단어 외우기' });
    d.timer!.hiddenAt = t0 + 60_000;
    expect(applyAway(d, t0 + 40 * 60_000, 60)).toBe(0);
    expect(d.timer!.runningSince).toBe(t0);
    const e = cis(); st2(e, 'eng', t0); e.timer!.hiddenAt = t0 + 60_000;
    expect(applyAway(e, t0 + 40 * 60_000, 60)).toBeGreaterThan(0);
  });
});
