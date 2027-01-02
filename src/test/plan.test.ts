import { describe, expect, it } from 'vitest';
import { RANGES } from '../data/admission28';
import { BALANCE, LOCAL } from '../data/recruit28';
import { PLAN28 } from '../data/plan28';
import { HUM28 } from '../data/hum28';
import { LOGOS, logoOf } from '../data/logos';
import { MIXED, UNIVS } from '../data/univs';
import { calcPlan, csatLine, csatOnly, fieldOf, has28, howText, humOf, humPlan, mineFor, myTotal, parseHow, parseJungsi, planLink, planOf, recScore, ruleText, searchJ, shortU, trackOf } from '../lib/plan';
import type { MockScore, SchoolGrade } from '../types';
import raw from '../../public/ipsi/jungsi.json?raw';
import { templateFor } from '../lib/schedule';

const mock = (kor: number, math: number, soc: number, sci: number, eng = 2): MockScore => ({ id: 'm', name: '학평', date: '2026-10-01', scores: { kor: { pct: kor }, math: { pct: math }, soc: { pct: soc }, sci: { pct: sci }, eng: { grade: eng } } } as MockScore);
const data = parseJungsi(JSON.parse(raw));

describe('2028 산출방식', () => {
  it('자료 형식: 이름·비율·영어표·교과표', () => {
    const names = new Set(data.univs.map((u) => u.u));
    for (const u of [...PLAN28.map((p) => p.u), ...Object.keys(BALANCE), ...Object.keys(LOCAL)]) expect(names.has(u) || /여대$|^포항공과대$/.test(u), u).toBe(true);
    for (const u of [...UNIVS, ...MIXED]) expect(names.has(shortU(u.name)) || u.id === 'dankook', u.name).toBe(true);
    expect(new Set(PLAN28.map((p) => p.u)).size).toBe(PLAN28.length);
    for (const p of PLAN28) {
      for (const h of p.how.split('|')) for (const s of parseHow(h)) expect(s.w.length <= s.ks.length, p.u).toBe(true);
      expect(howText(p.how).length).toBeGreaterThan(0);
      if (p.eng) { expect(p.eng.length, p.u).toBe(9); for (let i = 1; i < 9; i++) expect(p.engMinus ? p.eng[i] >= p.eng[i - 1] : p.eng[i] <= p.eng[i - 1], p.u).toBe(true); }
      if (p.rec) for (let i = 1; i < 5; i++) expect(p.rec.t[i] <= p.rec.t[i - 1], p.u).toBe(true);
      expect(planLink(p)).toMatch(/^https:/);
      expect(planOf(p.u).plan?.u).toBe(p.u);
    }
  });
  it('비율 계산: 고정, 잘 본 순서, 감점, 없는 영어표', () => {
    const m = mock(80, 90, 70, 60);
    expect(calcPlan({ how: '국20 수40 영20 탐20', eng: [100, 90, 80, 70, 60, 50, 40, 30, 20] }, m)!.total).toBeCloseTo(16 + 36 + 18 + 14);
    expect(calcPlan({ how: '국수영탐:50/50', eng: [100, 85, 0, 0, 0, 0, 0, 0, 0] }, m)!.total).toBeCloseTo(87.5);
    // 첫째로 쓴 영역은 둘째에서 빠진다
    expect(calcPlan({ how: '국수영:70 국수영탐:30' }, m)!.total).toBeCloseTo(90 * 0.7 + 80 * 0.3);
    const minus = calcPlan({ how: '국30 수40 사10 과20', eng: [0, 2, 5, 8, 11, 14, 18, 22, 26], engMinus: true }, m)!;
    expect(minus.total).toBeCloseTo(24 + 36 + 7 + 12); expect(minus.engNote).toContain('2점 감점');
    const none = calcPlan({ how: '국20 수30 영20 탐30' }, m)!;
    expect(none.total).toBeCloseTo((80 * 20 + 90 * 30 + 70 * 30) / 80); expect(none.engNote).toContain('뺀 값');
    expect(calcPlan({ how: '국25 수35 영20 탐20 | 국30 수30 영20 탐20' }, m)!.total).toBeCloseTo((80 * 25 + 90 * 35 + 70 * 20) / 80);
    expect(calcPlan({ how: '국50 수50' }, undefined)).toBeNull();
  });
  it('모든 대학이 만점이면 100점, 1등급 전 과목이면 교과 100점(1등급이 100인 대학)', () => {
    const top = mock(100, 100, 100, 100, 1);
    for (const p of PLAN28) if (!p.engMax) expect(calcPlan(p, top)!.total, p.u).toBeCloseTo(100);
    const gs = (['kor', 'math', 'eng', 'soc', 'sci'] as const).map((group, i): SchoolGrade => ({ id: String(i), term: '1-1', subject: group, group, kind: 'common', credits: 4, grade: 1, achieve: 'A' }));
    for (const p of PLAN28) if (p.rec && (!p.rec.ach || p.rec.ach[0] === 100)) expect(recScore(p.rec, gs), p.u).toBeCloseTo(100);
  });
  it('이미 앱에 있던 대학과 본교 공유 캠퍼스', () => {
    expect(planOf('인하대').own?.id).toBe('inha');
    expect(ruleText(planOf('인하대').own!.rule)).toEqual(['국어 25% + 수학 35% + 영어 10% + 탐구 2과목 평균 30%']);
    for (const a of [...UNIVS, ...MIXED]) expect(ruleText(a.jungsi).join(' '), a.name).not.toMatch(/undefined|NaN/);
    expect(data.lines.find((l) => l.u === '인하대' && l.h === '첨단바이오의약학과')!.years[2]).toMatchObject({ 4: 86.67 });
    expect(planOf('경기대(서울)').same).toBe('경기대');
    expect(has28('인제대')).toBe(true); expect(planOf('인제대').plan?.y27).toBeFalsy(); expect(planOf('인제대').plan?.page).toBe(19);
    expect(data.univs.filter((u) => u.plan).length).toBeGreaterThan(90);
  });
});

describe('수능 100% 정시', () => {
  it('수능만 또는 수능 + 출결만 있으면 포함, 교과·면접·서류가 섞이면 제외, 원문이 없으면 null', () => {
    for (const u of ['인하대', '중앙대', '명지대', '대구대', '한경국립대', '경남대', '영남대', '경희대', '고려대']) expect(csatOnly(u), u).toBe(true);
    for (const u of ['부산대', '경북대', '충남대', '서울대', '연세대', '한양대', '동국대', '홍익대', '총신대', '청운대', '연세대(미래)']) expect(csatOnly(u), u).toBe(false);
    expect(csatOnly('조선대')).toBeNull();
  });
  it('검색에 넣으면 그 대학 학과만, 면접·실기 학과는 빠짐', () => {
    const q = { field: 'all', region: '', group: '', elig: 'mine', text: '', sort: 'high' } as const;
    const all = searchJ(data, q, undefined), only = searchJ(data, { ...q, csat: true }, undefined);
    expect(only.length).toBeGreaterThan(500); expect(only.length).toBeLessThan(all.length);
    expect(only.every((h) => csatOnly(h.l.u) === true && fieldOf(h.l.h) !== 'art')).toBe(true);
    expect(data.lines.filter((l) => l.u === '울산대' && l.h === '의예과').some(csatLine)).toBe(false);
  });
  it('기본점수가 깔린 영어표는 실제 차이로 환산', () => {
    const c = calcPlan(PLAN28.find((p) => p.u === '국립창원대')!, mock(80, 80, 80, 80, 2))!;
    expect(c.lines.find((l) => l.label === '영어')!.pct).toBeCloseTo(86.25);
  });
});

describe('정시 검색', () => {
  it('생명·바이오에 자유전공이 섞이지 않고, 다른 지역 지역인재가 없다', () => {
    expect(fieldOf('자유전공학부')).toBe('free'); expect(fieldOf('생명공학과')).toBe('bio'); expect(fieldOf('간호학과')).toBe('med'); expect(fieldOf('국어국문학과')).toBe('hum'); expect(fieldOf('화학과')).toBe('sci');
    expect(fieldOf('제약공학과')).toBe('drug'); expect(fieldOf('약학과')).toBe('pharm'); expect(new Set(data.lines.map((l) => fieldOf(l.h))).size).toBe(8);
    const q = { field: 'rec', region: '', group: '', elig: 'mine', text: '인하대', sort: 'high' } as const;
    const r = searchJ(data, q, mock(80, 80, 80, 80));
    expect(r.length).toBeGreaterThan(2); expect(r.every((h) => h.l.u === '인하대')).toBe(true);
    expect(data.lines.filter((l) => l.elig === 1).every((l) => l.region === '부산·울산·경남')).toBe(true);
    expect(data.univs.some((u) => /여대|여자/.test(u.u))).toBe(false);
  });
});

describe('일요일·출제 범위', () => {
  it('일요일은 실모 없이 오답노트', () => {
    const l = templateFor('2027-01-10').map((x) => x.label);
    expect(l.some((x) => /실모|수학 오답/.test(x))).toBe(false);
    expect(l.filter((x) => x.startsWith('오답노트'))).toHaveLength(3);
  });
  it('시험 7개, 날짜순, 8월부터 전 범위', () => {
    expect(RANGES.map((r) => r.date)).toEqual([...RANGES.map((r) => r.date)].sort());
    expect(RANGES.filter((r) => r.full).map((r) => r.name)).toEqual(['8월 모평', '10월 학평', '2028 수능']);
  });
});

describe('계열별 반영 비율·로고', () => {
  const names = new Set(data.univs.map((u) => u.u));
  it('산출방식이 있는 대학은 모두 인문 비율도 있고, 만점이면 100점', () => {
    for (const u of Object.keys(HUM28)) expect(names.has(u), u).toBe(true);
    for (const u of data.univs) if (planOf(u.u).plan || planOf(u.u).own) expect(humOf(u.u), u.u).not.toBeNull();
    const top = mock(100, 100, 100, 100, 1);
    for (const u of Object.keys(HUM28)) for (const t of ['hum', 'biz'] as const) {
      const h = humPlan(u, t); if (!h) continue;
      for (const x of h.how.split('|')) { const sum = parseHow(x).reduce((n, s) => n + s.w.reduce((a, b) => a + b, 0), 0); expect([95, 99, 100, 900, 300, 400, 500, 560, 690, 700, 800, 1000].some((v) => Math.abs(v - sum) < 0.2), `${u} ${t} ${sum}`).toBe(true); }
      if (h.eng) { expect(h.eng.length, u).toBe(9); for (let i = 1; i < 9; i++) expect(h.engMinus ? h.eng[i] >= h.eng[i - 1] : h.eng[i] <= h.eng[i - 1], u).toBe(true); }
      if (!h.engMax && !(h.eng && Math.max(...h.eng) !== h.eng[0] && !h.engMinus)) expect(myTotal(u, top, t)!.total, u).toBeCloseTo(100);
    }
  });
  it('학과 이름으로 계열을 고르고 그 비율로 계산', () => {
    expect(trackOf('부산대', '국어국문학과')).toBe('hum'); expect(trackOf('부산대', '생명과학과')).toBe('sci'); expect(trackOf('숭실대', '경영학부')).toBe('biz'); expect(trackOf('부산대', '경영학과')).toBe('hum');
    expect(trackOf('서울시립대', '행정학과')).toBe('hum'); expect(trackOf('서울시립대', '세무학과')).toBe('biz');
    const m = mock(90, 60, 80, 70);
    expect(myTotal('부산대', m, 'hum')!.total).toBeGreaterThan(myTotal('부산대', m)!.total);
    expect(mineFor('동국대', m, 'hum')!).toBeGreaterThan(mineFor('동국대', m)!);
    expect(mineFor('가천대', m, 'hum')).toBe(mineFor('가천대', m));
    expect(planOf('국립순천대').plan!.how).toBe('수33.3 영33.3 국탐:33.3');
  });
  it('로고 파일이 실제로 있고, 대부분의 대학에 로고가 있다', () => {
    const files = Object.keys(import.meta.glob('/public/univs/*.webp'));
    for (const [u, id] of Object.entries(LOGOS)) expect(files, u).toContain(`/public/univs/${id}.webp`);
    expect([...names].filter((u) => !logoOf(u)).length).toBeLessThan(12);
  });
});
