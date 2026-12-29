// 수시 입결(2024~2026학년도): 자료 불러오기, 9등급↔5등급 환산, 내 내신과 비교, 조건 검색
import type { SchoolGrade } from '../types';
import { avgGrade, isCore } from './grades';

/** [모집, 경쟁률, 충원, 50%컷, 70%컷, 최종등록자 평균?]. 0이면 그해 모집 없음 */
export type YearCell = [number | null, number | null, number | null, number | null, number | null, number?] | 0;
/** [0 교과 | 1 종합, 전형 번호, 2024, 2025, 2026] */
type RawLine = [0 | 1, number, YearCell, YearCell, YearCell];
export interface RawIpsi { u: [string, string][]; h: string[]; j: [string, 0 | 1 | 2][]; hy: string[]; d: [number, number, number, RawLine[]][] }

export interface Line { type: '교과' | '종합'; name: string; /** 0 일반, 1 지역인재(부산·울산·경남만 남김), 2 기회균형·특수 목적 */ elig: 0 | 1 | 2; years: [YearCell, YearCell, YearCell] }
export interface Dept { id: string; u: string; region: string; h: string; hy: string; kind: Kind; lines: Line[] }
export interface Ipsi { depts: Dept[]; byId: Map<string, Dept>; regions: string[]; univs: { u: string; region: string; n: number }[] }

export const YEARS = [2024, 2025, 2026] as const;
export const deptId = (u: string, h: string) => `${u}|${h}`;
const BIO = /^(?!철학).*(생명|바이오|생물|생화학|(?<!자)유전공|유전체)/;
/** 희망 계열: drug 제약·신약(4년제), pharm 약학과·한약학과(합격선이 높아 추천과 따로), bio 생명·바이오 */
export type Kind = 'drug' | 'pharm' | 'bio' | null;
const DRUG = /신약|제약|바이오로직스|의약(?!관리)|약과학|백신/;
export const kindOf = (h: string): Kind => (/협약/.test(h) ? null : /^제약학과/.test(h) ? 'pharm' : DRUG.test(h) ? 'drug' : /약학/.test(h) ? 'pharm' : BIO.test(h) ? 'bio' : null);

/** 사는 곳(경남 김해): 지역인재는 부산·울산·경남 대학 것만 쓸 수 있다. '지역균형'은 학교장추천이라 전국 어디서나 가능 → 남김 */
export const HOME = '부산·울산·경남';
const LOCAL_ONLY = /^(지역기균|지역저소득|지역특별기균|강원|전남)/;
const usable = (region: string, name: string, elig: 0 | 1 | 2) => region === HOME || (elig !== 1 && !LOCAL_ONLY.test(name));

export function parseIpsi(raw: RawIpsi): Ipsi {
  const depts = raw.d.map(([u, h, hy, ls]): Dept => {
    const [name, region] = raw.u[u];
    return {
      id: deptId(name, raw.h[h]), u: name, region, h: raw.h[h], hy: raw.hy[hy], kind: raw.hy[hy] === '인문' || raw.hy[hy] === '예체능' || (raw.hy[hy] !== '자연' && kindOf(raw.h[h]) === 'bio') ? null : kindOf(raw.h[h]),
      lines: ls.filter(([, j]) => usable(region, raw.j[j][0], raw.j[j][1])).map(([t, j, ...years]) => ({ type: t ? '종합' : '교과', name: raw.j[j][0], elig: raw.j[j][1], years })),
    };
  }).filter((d) => d.lines.length);
  const n = new Map<string, number>();
  for (const d of depts) if (d.lines.some((l) => l.years[2])) n.set(d.u, (n.get(d.u) ?? 0) + 1);
  return {
    depts, byId: new Map(depts.map((d) => [d.id, d])),
    regions: ['서울', '경기·인천', '대전·충청', '강원', '전라', '대구·경북', '부산·울산·경남', '제주'],
    univs: raw.u.filter(([u]) => n.has(u)).map(([u, region]) => ({ u, region, n: n.get(u)! })),
  };
}

let cache: Promise<Ipsi> | null = null;
/** 처음 열 때 한 번만 받는다(약 370KB). 실패하면 다음 호출에서 다시 시도 */
export function loadIpsi(): Promise<Ipsi> {
  cache ??= fetch(`${import.meta.env.BASE_URL}ipsi/susi.json`).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<RawIpsi>;
  }).then(parseIpsi).catch((e) => { cache = null; throw e; });
  return cache;
}

/* ---------- 9등급 ↔ 5등급 (교육청·대학 환산표 평균, 추정) ---------- */
/** 5등급 1.00, 1.05, … 5.00에 해당하는 9등급 */
const NINE = [1.39, 1.5, 1.61, 1.72, 1.82, 1.93, 2.03, 2.12, 2.22, 2.31, 2.39, 2.47, 2.55, 2.65, 2.74, 2.82, 2.9, 3, 3.09, 3.18, 3.27, 3.37, 3.44, 3.54, 3.62, 3.7, 3.78, 3.87, 3.95, 4.03, 4.11, 4.19, 4.27, 4.36, 4.43, 4.52, 4.6, 4.68, 4.77, 4.85, 4.94,
  5.02, 5.11, 5.18, 5.26, 5.34, 5.42, 5.49, 5.58, 5.65, 5.74, 5.8, 5.89, 5.96, 6.04, 6.12, 6.2, 6.29, 6.37, 6.45, 6.54, 6.62, 6.71, 6.79, 6.87, 6.95, 7.04, 7.12, 7.2, 7.28, 7.36, 7.44, 7.54, 7.64, 7.71, 7.8, 7.89, 8.01, 8.19, 8.47, 8.79];
export function to9(g5: number): number {
  const x = Math.min(Math.max((g5 - 1) / 0.05, 0), NINE.length - 1), i = Math.min(Math.floor(x), NINE.length - 2);
  return NINE[i] + (x - i) * (NINE[i + 1] - NINE[i]);
}
export function to5(g9: number): number {
  if (g9 <= NINE[0]) return 1;
  const i = NINE.findIndex((v) => v >= g9);
  if (i < 0) return 5;
  return 1 + 0.05 * (i - 1 + (g9 - NINE[i - 1]) / (NINE[i] - NINE[i - 1]));
}

/* ---------- 판정 ---------- */
export const TIERS = ['안정', '적정', '소신', '상향', '매우 상향'] as const;
export type Tier = (typeof TIERS)[number];
/** 합격선 − 내 내신(둘 다 9등급). +면 내 내신이 더 좋다 */
export function tierOf(gap: number): Tier {
  const d = Math.round(gap * 100) / 100;
  return d >= 0.4 ? '안정' : d >= -0.1 ? '적정' : d >= -0.4 ? '소신' : d >= -0.9 ? '상향' : '매우 상향';
}
export interface Cut { year: number; g9: number; /** 70%컷이 없어 평균·50%컷으로 대신함 */ mid: boolean }
/** 비교에 쓸 합격선: 가장 최근 70%컷, 한 번도 없으면 가장 최근 평균·50%컷 */
export function repCut(l: Line): Cut | null {
  for (let i = 2; i >= 0; i--) { const y = l.years[i]; if (y && y[4] != null) return { year: YEARS[i], g9: y[4], mid: false }; }
  for (let i = 2; i >= 0; i--) { const y = l.years[i], m = y && midOf(y); if (m) return { year: YEARS[i], g9: m, mid: true }; }
  return null;
}
export const midOf = (y: Exclude<YearCell, 0>): number | null => y[5] ?? y[3];
/** 지원 ÷ (모집 + 충원) */
export const realRate = (y: YearCell): number | null => (y && y[0] && y[1] != null ? (y[0] * y[1]) / (y[0] + (y[2] ?? 0)) : null);
export const myCore = (grades: SchoolGrade[]) => avgGrade(grades.filter(isCore));

/* ---------- 조건 검색 ---------- */
export type Group = 'rec' | '제약' | '약학' | '자연' | '인문' | '의학' | '예체능' | '통합' | 'all';
export interface Query { type: '교과' | '종합'; group: Group; region: string; elig: 'mine' | 0 | 1 | 'all'; text: string; sort: 'high' | 'low' | 'rate' }
export interface Hit { key: string; dept: Dept; line: Line; cut: Cut; gap: number | null; tier: Tier | null; real: number | null }

const norm = (s: string) => s.replace(/[\s·]/g, '').toLowerCase();
export const inGroup = (d: Dept, g: Group) => g === 'all' || (g === 'rec' ? d.kind === 'drug' || d.kind === 'bio' : g === '제약' ? d.kind === 'drug' : g === '약학' ? d.kind === 'pharm' : d.hy === g);
/** 대학·학과 이름에 낱말이 모두 들어 있으면 맞음 */
export function matches(d: Dept, text: string): boolean {
  const t = norm(d.u) + norm(d.h);
  return text.trim().split(/\s+/).filter(Boolean).every((w) => t.includes(norm(w).replace(/대학교$/, '대')));
}
/** 2026학년도에 모집했고 합격선이 있는 전형만 */
export function search(x: Ipsi, q: Query, my5: number | null): Hit[] {
  const my9 = my5 == null ? null : to9(my5);
  const out: Hit[] = [];
  for (const d of x.depts) {
    if ((q.region && d.region !== q.region) || !inGroup(d, q.group) || !matches(d, q.text)) continue;
    d.lines.forEach((line, i) => {
      if (line.type !== q.type || !line.years[2] || (q.elig === 'mine' ? line.elig > 1 : q.elig !== 'all' && line.elig !== q.elig)) return;
      const cut = repCut(line);
      if (!cut) return;
      const gap = my9 == null ? null : cut.g9 - my9;
      out.push({ key: `${d.id}|${i}`, dept: d, line, cut, gap, tier: gap == null ? null : tierOf(gap), real: realRate(line.years[2]) });
    });
  }
  const by = q.sort === 'rate' ? (h: Hit) => h.real ?? 999 : (h: Hit) => (q.sort === 'low' ? -h.cut.g9 : h.cut.g9);
  const first = (h: Hit) => Number(q.group === 'rec' && h.dept.kind !== 'drug'); // 추천은 제약·신약 먼저
  return out.sort((a, b) => first(a) - first(b) || by(a) - by(b) || a.dept.u.localeCompare(b.dept.u, 'ko'));
}
/** 처음 자료가 있는 해와 마지막 해의 70%컷 차이(+면 합격선이 내려가 쉬워짐) */
export function trend(l: Line): number | null {
  const v = l.years.flatMap((y) => (y && y[4] != null ? [y[4]] : []));
  return v.length < 2 ? null : v[v.length - 1] - v[0];
}
