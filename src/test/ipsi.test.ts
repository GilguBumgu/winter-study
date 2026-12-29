import { describe, expect, it } from 'vitest';
import { HOME, kindOf, parseIpsi, realRate, repCut, search, tierOf, to5, to9, trend, type Query, type RawIpsi } from '../lib/ipsi';

const files = import.meta.glob('../../public/ipsi/susi.json', { eager: true, import: 'default' });
const x = parseIpsi(Object.values(files)[0] as RawIpsi);
const line = (id: string, name: string) => x.byId.get(id)!.lines.find((l) => l.name === name)!;
const q: Query = { type: '교과', group: 'rec', region: '', elig: 0, text: '', sort: 'high' };

describe('수시 입결 자료', () => {
  it('인하대 공식 2026 결과와 같다', () => {
    expect(line('인하대|생명공학과', '지역균형').years[2]).toEqual([5, 6, 11, 1.72, 1.79]);
    expect(line('인하대|생명과학과', '인하미래인재면접').years[2]).toEqual([10, 20, 6, 2.29, 2.43]);
    expect(line('인하대|바이오식품공학과', '인하미래인재면접').years[2]).toMatchObject({ 3: 2.5, 4: 2.58 });
  });
  it('빈칸을 채운 값은 평균으로 구분된다', () => {
    expect(line('동국대|생명과학과', 'Do Dream').years[1]).toEqual([10, 32.1, 4, null, null, 2.22]);
    expect(line('동국대|생명과학과', '학교장추천').years[1]).toMatchObject({ 5: 1.11 });
    expect(line('인천대|생명과학전공', '자기추천').years[0]).toMatchObject({ 5: 3 });
    expect(line('가톨릭대|생명공학과', '잠재능력-서류').years[1]).toEqual([11, 38.55, 6, null, null, 2.56]);
    expect(line('경희대|물리학과', '지역균형').years[2]).toMatchObject({ 3: 1.58, 4: 1.62 });
  });
  it('지역인재는 부산·울산·경남만 남고, 지역균형(학교장추천)은 전국 그대로', () => {
    const local = x.depts.flatMap((d) => d.lines.filter((l) => l.elig === 1).map(() => d.region));
    expect(local.length).toBeGreaterThan(0);
    expect(new Set(local)).toEqual(new Set([HOME]));
    expect(x.depts.filter((d) => d.region !== HOME).flatMap((d) => d.lines).filter((l) => /^(지역인재|지역기균|강원|전남)/.test(l.name))).toEqual([]);
    expect(line('인하대|생명공학과', '지역균형').elig).toBe(0);
    expect(x.depts.every((d) => d.lines.length)).toBe(true);
    const mine = search(x, { ...q, group: 'all', elig: 'mine' }, 2);
    expect(mine.every((h) => h.line.elig === 0 || h.dept.region === HOME)).toBe(true);
    expect(mine.some((h) => h.line.elig === 1)).toBe(true);
  });
  it('여대는 없고 전남대 여수는 남는다', () => {
    expect(x.univs.filter((u) => /여대|여자/.test(u.u))).toEqual([]);
    expect(x.univs.some((u) => u.u === '전남대(여수)')).toBe(true);
  });
  it('등급과 인원이 상식 범위 안이다', () => {
    for (const d of x.depts) for (const l of d.lines) for (const y of l.years) if (y) {
      for (const g of [y[3], y[4], y[5]]) if (g != null && (g < 1 || g > 9)) throw new Error(`${d.id} ${g}`);
      if (y[1] != null && (y[1] < 0 || y[1] > 300)) throw new Error(`${d.id} 경쟁률 ${y[1]}`);
    }
  });
});

describe('환산과 판정', () => {
  it('9↔5등급이 서로 맞물린다', () => {
    expect(to9(2)).toBeCloseTo(3.27); expect(to5(3.27)).toBeCloseTo(2);
    expect(to5(1)).toBe(1); expect(to5(9)).toBe(5); expect(to9(5)).toBeCloseTo(8.79);
    for (let g = 1; g <= 5; g += 0.07) expect(to5(to9(g))).toBeCloseTo(g, 5);
  });
  it('판정 경계', () => {
    expect([0.4, 0.39, -0.1, -0.11, -0.4, -0.41, -0.9, -0.91].map(tierOf)).toEqual(['안정', '적정', '적정', '소신', '소신', '상향', '상향', '매우 상향']);
  });
  it('70%컷이 없으면 옛해 70%컷, 그것도 없으면 평균', () => {
    const l = { type: '종합' as const, name: '', elig: 0 as const, years: [[5, 2, 5, 2, 2.5], [5, 2, 5, null, null, 3], [2, 4, 0, null, null]] as never };
    expect(repCut(l)).toEqual({ year: 2024, g9: 2.5, mid: false });
    expect(repCut({ ...l, years: [0, [5, 2, 5, null, null, 3], 0] })).toEqual({ year: 2025, g9: 3, mid: true });
    expect(repCut({ ...l, years: [0, 0, [1, 2, 0, null, null]] })).toBeNull();
    expect(realRate([5, 6, 5, null, null])).toBe(3);
    expect(trend({ ...l, years: [[1, 1, 1, 2, 2], 0, [1, 1, 1, 2, 1.5]] })).toBe(-0.5);
  });
  it('추천은 제약 먼저 그다음 생명·바이오, 특별전형은 기본에서 뺀다', () => {
    const h = search(x, q, 2);
    expect(h.length).toBeGreaterThan(100);
    expect(h.every((r) => (r.dept.kind === 'drug' || r.dept.kind === 'bio') && r.line.elig === 0 && r.line.type === '교과' && r.tier)).toBe(true);
    expect(h.some((r) => r.dept.h.startsWith('자유전공'))).toBe(false);
    const cut = h.findIndex((r) => r.dept.kind === 'bio');
    expect(cut).toBeGreaterThan(10); expect(h.slice(cut).every((r) => r.dept.kind === 'bio')).toBe(true);
    expect(h[0].cut.g9).toBeLessThanOrEqual(h[cut - 1].cut.g9); expect(h[cut].cut.g9).toBeLessThanOrEqual(h[h.length - 1].cut.g9);
    expect(['혁신신약학과', '바이오의약학과', '제약공학과', '약과학과', '식품제약학부'].map(kindOf)).toEqual(Array(5).fill('drug'));
    expect(['약학과', '약학과(6년제)', '제약학과', '한약학과', '약학부'].map(kindOf)).toEqual(Array(5).fill('pharm'));
    expect(['반도체협약학과', '의약관리학과', '자유전공학부'].map(kindOf)).toEqual([null, null, null]);
    // 다른 계열도 그대로 찾을 수 있음
    expect(new Set(search(x, { ...q, group: 'all' }, 2).map((r) => r.dept.hy)).size).toBe(5);
    expect(search(x, { ...q, group: '약학' }, 2).length).toBeGreaterThan(10);
    expect(search(x, { ...q, text: '인하대학교 생명공학' }, null).map((r) => r.dept.id)).toEqual(['인하대|생명공학과']);
    expect(search(x, { ...q, group: '인문', region: '제주' }, 3).every((r) => r.dept.u === '제주대' || r.dept.region === '제주')).toBe(true);
  });
});
