import { describe, expect, it } from 'vitest';
import { isLessonWord, parseWordText, wmToday } from '../lib/wordmaster';
import { homeworkFor } from '../lib/academy';
import type { WordMaster } from '../types';

const mk = (): WordMaster => ({ title: '워드마스터', unit: 'Day', from: 1, to: 10, perDay: 2, done: { mean: {}, spell: {} } });

describe('워드마스터 하루 분량', () => {
  it('앞 번호부터 뜻·철자 2개씩', () => {
    const wm = mk();
    expect(wmToday(wm, 'mean', '2027-01-05')).toEqual([1, 2]);
    expect(wmToday(wm, 'spell', '2027-01-05')).toEqual([1, 2]);
  });
  it('오늘 하나 끝내도 오늘 목록은 그대로(다음 번호가 끼어들지 않음)', () => {
    const wm = mk(); wm.done.mean['1'] = '2027-01-05';
    expect(wmToday(wm, 'mean', '2027-01-05')).toEqual([1, 2]);
  });
  it('끝낸 건 다음 날 빠지고, 못 끝낸 건 다음 날 똑같이', () => {
    const wm = mk(); wm.done.mean['1'] = '2027-01-05';
    expect(wmToday(wm, 'mean', '2027-01-06')).toEqual([2, 3]);
    expect(wmToday(wm, 'spell', '2027-01-06')).toEqual([1, 2]);
  });
  it('마지막 번호 뒤로는 안 나감', () => {
    const wm = mk(); for (let n = 1; n <= 9; n++) wm.done.mean[String(n)] = '2027-01-04';
    expect(wmToday(wm, 'mean', '2027-01-05')).toEqual([10]);
  });
});

describe('학원 단어 글자 읽기', () => {
  it('워드마스터·뜻/철자·시작 번호', () => {
    expect(parseWordText('워드마스터 수능2000(뜻) 21-40')).toEqual({ wm: true, kind: 'mean', start: 21 });
    expect(parseWordText('워드 마스터(철자) Day 3')).toEqual({ wm: true, kind: 'spell', start: 3 });
    expect(parseWordText('수능필수(뜻) 21-40').wm).toBe(false);
  });
  it('수업 단어는 영어 숙제에서 빠지고 단어 쪽으로', () => {
    expect(isLessonWord({ name: '단어장 정리', wb: '수능필수 21-40' })).toBe(true);
    expect(isLessonWord({ name: '수업 단어 암기' })).toBe(true);
    expect(isLessonWord({ name: '독해 지문 3개' })).toBe(false);
    const data = { assignments: [
      { date: '2027-01-05', name: '독해 지문 3개', status: 'none' },
      { date: '2027-01-05', name: '단어장 정리', status: 'none', wb: '수능필수 21-40' },
    ] };
    expect(homeworkFor(data, '2027-01-05', '2026-12-22', '2027-01-08').map((x) => x.name)).toEqual(['독해 지문 3개']);
    expect(homeworkFor(data, '2027-01-05', '2026-12-22', '2027-01-08', true).map((x) => x.name)).toEqual(['단어장 정리']);
  });
});
