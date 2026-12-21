import { describe, expect, it } from 'vitest';
import { applyInboxItem, parseInbox } from '../lib/inbox';
import { createInitialState } from '../storage';
import { buildDay } from '../lib/day';

describe('캘린더 AI가 보낸 일정', () => {
  it('종일 일정이 들어오면 그날 강의는 다른 날로 옮겨진다', () => {
    const s = createInitialState();
    const day = '2027-01-12';
    s.plan = { ...s.plan };
    const before = Object.values(s.plan.days[day] ?? {}).flat().length;
    expect(before).toBeGreaterThan(0);
    const msg = applyInboxItem(s, parseInbox('m1', 'calendar', JSON.stringify({ events: [{ id: 'u1', title: '가족 여행', date: day }] })), '2027-01-05');
    expect(msg).toMatch(/1개 반영/);
    expect(Object.values(s.plan.days[day] ?? {}).flat().length).toBe(0);
    expect(buildDay(s, day).some((b) => b.kind === 'event' && b.label === '가족 여행')).toBe(true);
  });
  it('시간 일정은 겹치는 블록만 빠진다', () => {
    const s = createInitialState();
    applyInboxItem(s, parseInbox('m2', 'calendar', { events: [{ id: 'u2', title: '치과', date: '2027-01-12', start: '19:00', end: '20:30' }] }), '2027-01-05');
    const blocks = buildDay(s, '2027-01-12');
    expect(blocks.some((b) => b.label === '치과')).toBe(true);
    expect(blocks.filter((b) => b.kind !== 'event' && b.start < 20 * 60 + 30 && b.end > 19 * 60)).toHaveLength(0);
    expect(blocks.some((b) => b.track === 'math')).toBe(true);
  });
  it('같은 id로 다시 보내면 덮어쓰고, deleted로 지운다', () => {
    const s = createInitialState();
    applyInboxItem(s, parseInbox('a', 'calendar', { events: [{ id: 'u3', title: 'A', date: '2027-01-20', start: '9:00', end: '10:00' }] }), '2027-01-05');
    applyInboxItem(s, parseInbox('b', 'calendar', { events: [{ id: 'u3', title: 'B', date: '2027-01-20', start: '09:00', end: '10:00' }] }), '2027-01-05');
    expect(s.events.filter((e) => e.id === 'u3').map((e) => e.title)).toEqual(['B']);
    applyInboxItem(s, parseInbox('c', 'calendar', { deleted: ['u3'] }), '2027-01-05');
    expect(s.events.find((e) => e.id === 'u3')).toBeUndefined();
  });
  it('소식·할 일·진도', () => {
    const s = createInitialState();
    applyInboxItem(s, parseInbox('n1', 'news', { kind: 'delivery', title: 'IDEA 대수 배송 출발' }), '2027-01-05');
    applyInboxItem(s, parseInbox('t1', 'todo', { text: '교재 수령', due: '2027-01-07' }), '2027-01-05');
    applyInboxItem(s, parseInbox('p1', 'progress', { courses: [{ id: 'jnb-master', doneLectures: 30 }] }), '2027-01-05');
    expect(s.news.some((n) => n.title === 'IDEA 대수 배송 출발')).toBe(true);
    expect(s.todos.some((t) => t.text === '교재 수령' && t.due === '2027-01-07')).toBe(true);
    expect(Object.keys(s.progress['jnb-master'].done)).toHaveLength(30);
  });
  it('형식이 틀리면 오류', () => {
    const s = createInitialState();
    expect(() => parseInbox('x', 'calendar', '{깨짐')).toThrow();
    expect(() => applyInboxItem(s, parseInbox('y', 'weird', {}), '2027-01-05')).toThrow();
  });
});

import { parseJoinInput } from '../lib/sync';
describe('연결 칸: 코드 또는 링크', () => {
  it('코드만', () => expect(parseJoinInput('abcd-efgh-jkmn-pqrs-tuvw-xyz2')).toEqual({ code: 'ABCDEFGHJKMNPQRSTUVWXYZ2', fb: null }));
  it('QR 링크 통째로', () => {
    const r = parseJoinInput('https://gilgubumgu.github.io/winter-study/#/settings?sync=ABCDEFGHJKMNPQRSTUVWXYZ2&fb=eyJhIjoxfQ');
    expect(r).toEqual({ code: 'ABCDEFGHJKMNPQRSTUVWXYZ2', fb: 'eyJhIjoxfQ' });
  });
});
