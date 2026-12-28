import { describe, expect, it } from 'vitest';
import { MIXED, UNIVS } from '../data/univs';
import { jungsiResult, latestMock, minCheck, mixedResult, okGrade, recordResult, simulate31 } from '../lib/admission';
import type { MockScore, SchoolGrade } from '../types';

const g = (subject: string, group: SchoolGrade['group'], grade: number | undefined, achieve: SchoolGrade['achieve'], credits = 4): SchoolGrade => ({ id: subject, term: '2-1', subject, group, credits, grade, achieve });
const gs = [g('공통국어1', 'kor', 2, 'A'), g('대수', 'math', 1, 'A'), g('영어Ⅰ', 'eng', 3, 'B'), g('물리학', 'sci', 2, 'A', 3), g('역학과 에너지', 'sci', 3, 'B', 3), g('체육1', 'etc', undefined, 'A', 2)];
const mock: MockScore = { id: 'm', name: 't', date: '2026-10-01', scores: { kor: { grade: 3, pct: 80 }, math: { grade: 2, pct: 90 }, eng: { grade: 2 }, hist: { grade: 4 }, soc: { grade: 3, pct: 80 }, sci: { grade: 2, pct: 90 } } };
const logos = Object.keys(import.meta.glob('/public/univs/*.webp'));
const mx = (id: string) => MIXED.find((u) => u.id === id)!;

describe('대학 기준 성적', () => {
  it('모든 대학에 로고가 있고 id가 겹치지 않는다', () => {
    for (const l of [UNIVS, MIXED]) expect(new Set(l.map((u) => u.id)).size).toBe(l.length);
    for (const u of [...UNIVS, ...MIXED]) expect(logos, u.id).toContain(`/public/univs/${u.id}.webp`);
  });
  it('여대는 없고, 반영 비율 합은 100이다', () => {
    for (const u of MIXED) {
      expect(u.name).not.toMatch(/여자/);
      expect(u.csat + u.rec + (u.extra ? Number(u.extra.match(/\d+/)![0]) : 0), u.id).toBe(100);
    }
  });
  it('학점으로 가중하고 등급 없는 과목은 뺀다', () => {
    const r = recordResult(mx('knu').record!, gs);
    expect(r.avg).toBeCloseTo((2 * 4 + 1 * 4 + 3 * 4 + 2 * 3 + 3 * 3) / 18, 5);
  });
  it('홍익대 정시는 공통과목을 빼고 성취도로 본다', () => {
    const r = mixedResult(mx('hongik'), gs);
    expect(r.rate).toBeCloseTo((100 * 4 + 90 * 4 + 100 * 3 + 90 * 3) / 14, 5);
  });
  it('서강대는 상위 등급 평균 2등급까지 만점이다', () => {
    const r = mixedResult(mx('sogang'), gs);
    expect(r.rate).toBe(100); expect(r.verdict).toBe('ok');
  });
  it('충남대는 석차와 성취도를 반씩 본다', () => {
    const r = mixedResult(mx('cnu'), [g('대수', 'math', 2, 'A')]);
    expect(r.rate).toBe(90); expect(r.loss).toBeCloseTo(1.5, 5);
  });
  it('손해가 1점 안쪽인 등급은 점수표가 완만할수록 넉넉하다', () => {
    expect(okGrade(mx('knu'))!).toBeGreaterThan(okGrade(mx('korea'))!);
    expect(okGrade(mx('korea'))!).toBeGreaterThan(okGrade(mx('cnu'))!);
    expect(okGrade(mx('snu'))).toBeNull();
  });
  it('정시 평균은 사·과 평균을 탐구로 본다', () => {
    for (const u of [...UNIVS, ...MIXED]) expect(jungsiResult(u.jungsi, mock)!.mean, u.id).toBeCloseTo(85, 5);
  });
  it('최저를 확인하고, 백분위가 빠진 시험은 건너뛴다', () => {
    expect(minCheck({ n: 2, sum: 4 }, mock)!.ok).toBe(true);
    expect(minCheck({ n: 2, sum: 4, hist: 3 }, mock)!.ok).toBe(false);
    expect(latestMock([mock, { ...mock, id: 'n', date: '2026-12-01', scores: { kor: { grade: 1 } } }])!.id).toBe('m');
  });
  it('3-1 예상은 이미 성적이 있으면 넣지 않는다', () => {
    expect(simulate31(gs, 1)).toHaveLength(gs.length + 6);
    expect(simulate31([{ ...gs[0], term: '3-1' }], 1)).toHaveLength(1);
  });
});
