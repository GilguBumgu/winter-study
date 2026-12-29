// 정시 계산: 대학마다 다른 백분위 평균 방식 맞추기, 3개년 합격선, 내년 예상 구간, 과목별 필요 점수, 수능까지의 길
import { CUTS, JYEARS, type Basis, type CutUnit, type JYear } from '../data/jungsi';
import type { JungsiRule } from '../data/univs';
import type { MockScore, MockSubject } from '../types';
import { jungsiResult, type JungsiResult } from './admission';

export type Pct = 'kor' | 'math' | 'soc' | 'sci';
export const PCTS: [Pct, string][] = [['kor', '국어'], ['math', '수학'], ['soc', '통합사회'], ['sci', '통합과학']];

export interface Line { label: string; /** 백분위 또는 영어 환산(100점) */ pct: number; /** 비중(%) */ w: number; point: number; /** 백분위 5점(영어는 1등급) 올리면 총점이 오르는 폭 */ up: number; eng?: number }
export interface Calc { lines: Line[]; total: number; type?: string; /** 비율이 아니라 따로 더하거나 빼는 영어 */ engNote: string | null; res: JungsiResult }

/** 대학 비율대로 100점 만점에 몇 점인지 한 줄씩 */
export function calc(rule: JungsiRule, m: MockScore): Calc | null {
  const res = jungsiResult(rule, m);
  if (!res) return null;
  const t = rule.types.find((x) => x.name === res.type) ?? rule.types[0];
  const eg = m.scores.eng?.grade;
  const engW = !rule.order && t.eng && rule.eng && !rule.engMinus && eg != null ? t.eng : 0;
  const all = res.shares.reduce((n, s) => n + s.w, 0) + engW;
  const lines: Line[] = res.shares.map((s) => {
    const w = (s.w / all) * 100;
    // 순서대로 비율을 주는 대학의 영어는 등급 점수라 1등급 올렸을 때로 셈한다
    if (s.label === '영어') { const next = eg! > 1 ? rule.eng![eg! - 2] : s.pct; return { label: s.label, pct: s.pct, w, point: (s.pct * w) / 100, up: ((next - s.pct) * w) / 100, eng: eg }; }
    return { label: s.label, pct: s.pct, w, point: (s.pct * w) / 100, up: (Math.min(5, 100 - s.pct) * w) / 100 };
  });
  if (engW) {
    const max = Math.max(...rule.eng!), at = (g: number) => (rule.eng![g - 1] / max) * 100, w = (engW / all) * 100;
    lines.push({ label: '영어', pct: at(eg!), w, point: (at(eg!) * w) / 100, up: eg! > 1 ? ((at(eg! - 1) - at(eg!)) * w) / 100 : 0, eng: eg });
  }
  const v = eg != null && rule.eng ? rule.eng[eg - 1] : null;
  const engNote = rule.order || engW ? null
    : v == null ? (t.eng ? `영어 ${t.eng}%는 등급 점수표가 공개되지 않아 뺐어요.` : null)
      : rule.engMinus ? (v ? `영어 ${eg}등급이라 총점에서 ${v}점을 따로 빼요.` : `영어 ${eg}등급은 감점이 없어요.`)
        : `영어 ${eg}등급은 ${rule.eng![0]}점 만점에 ${v}점을 따로 더해요.`;
  return { lines, total: lines.reduce((n, l) => n + l.point, 0), type: res.type, engNote, res };
}

export const simpleMean = (m: MockScore) => {
  const s = m.scores;
  return (s.kor!.pct! + s.math!.pct! + (s.soc!.pct! + s.sci!.pct!) / 2) / 3;
};
/** 그 대학이 공개한 평균 방식으로 본 내 점수 */
export function myValue(rule: JungsiRule, m: MockScore, basis: Basis): number {
  const s = m.scores, k = s.kor!.pct!, a = s.math!.pct!, so = s.soc!.pct!, sc = s.sci!.pct!;
  if (basis === 'half') return simpleMean(m);
  if (basis === 'one') return (k + a + Math.max(so, sc)) / 3;
  if (basis === 'four') return (k + a + so + sc) / 4;
  if (basis === 'ratioE') return calc(rule, m)?.total ?? simpleMean(m);
  return jungsiResult(rule, m)?.weighted ?? simpleMean(m);
}
export const BASIS_TEXT: Record<Basis, string> = {
  half: '국어·수학·탐구(2과목 평균)의 평균', one: '국어·수학·탐구(잘 본 1과목)의 평균', four: '국어·수학·탐구 2과목, 네 과목의 평균',
  ratio: '대학 반영 비율로 낸 평균', ratioE: '영어까지 넣어 대학 반영 비율로 낸 평균',
};

export interface Point { year: JYear; cut: number; /** 이 방식으로 본 내 점수 */ mine: number; gap: number; /** 내 국·수·탐 평균 눈금으로 옮긴 합격선 */ need: number }
export function points(rule: JungsiRule, basis: Basis, u: CutUnit, m: MockScore, extra = 0): Point[] {
  const mean = simpleMean(m);
  return JYEARS.flatMap((year) => {
    const y = u.y[year];
    if (y?.cut == null) return [];
    const mine = myValue(rule, m, y.basis ?? basis);
    const gap = mine - y.cut - extra;
    return [{ year, cut: y.cut, mine, gap, need: mean - gap }];
  });
}
export interface Forecast { lo: number; mid: number; hi: number; years: number }
/** 내년 예상 구간: 최근 해에 무게를 더 두고, 폭은 지난 변동의 절반(최소 1.5점). 한 해뿐이면 ±2.5점 */
export function forecast(ps: Point[]): Forecast | null {
  if (!ps.length) return null;
  const W: Record<JYear, number> = { 2024: 2, 2025: 3, 2026: 5 };
  const w = ps.reduce((n, p) => n + W[p.year], 0);
  const mid = ps.reduce((n, p) => n + p.need * W[p.year], 0) / w;
  const xs = ps.map((p) => p.need);
  const half = ps.length > 1 ? Math.max(1.5, (Math.max(...xs) - Math.min(...xs)) / 2) : 2.5;
  return { mid, lo: mid - half, hi: mid + half, years: ps.length };
}

export type Tier = 'safe' | 'fit' | 'try' | 'reach';
export const TIERS: { id: Tier; label: string; desc: string }[] = [
  { id: 'safe', label: '안정', desc: '합격선보다 3점 이상 높음' },
  { id: 'fit', label: '적정', desc: '합격선을 넘음' },
  { id: 'try', label: '소신', desc: '3점 안쪽으로 모자람' },
  { id: 'reach', label: '상향', desc: '3점 넘게 모자람' },
];
export const tierOf = (gap: number): Tier => (gap >= 3 ? 'safe' : gap >= -1e-9 ? 'fit' : gap >= -3 ? 'try' : 'reach');

/** 한 과목만 올려서 채우려면 몇 점이어야 하나. 100점으로도 안 되면 to = null */
export function solo(rule: JungsiRule, basis: Basis, m: MockScore, cut: number): { key: Pct; label: string; from: number; to: number | null }[] {
  return PCTS.map(([key, label]) => {
    const from = m.scores[key]!.pct!;
    let to: number | null = null;
    for (let v = Math.ceil(from); v <= 100; v++) if (myValue(rule, withPct(m, { [key]: v }), basis) >= cut - 1e-9) { to = v; break; }
    return { key, label, from, to };
  });
}

export function withPct(m: MockScore, p: Partial<Record<Pct, number>>, eng?: number): MockScore {
  const scores: MockScore['scores'] = { ...m.scores };
  for (const [k, v] of Object.entries(p) as [MockSubject, number][]) scores[k] = { ...scores[k], pct: Math.max(0, Math.min(100, v)) };
  if (eng) scores.eng = { ...scores.eng, grade: eng };
  return { ...m, scores };
}
/** 학평에는 N수생이 없어 백분위가 높게 나온다. 네 과목에서 같은 점수를 뺀 가정 */
export const minus = (m: MockScore, d: number): MockScore => withPct(m, Object.fromEntries(PCTS.map(([k]) => [k, m.scores[k]!.pct! - d])));
/** 교육청 학력평가인지(평가원 모평·수능은 N수생이 들어 있다) */
export const isSchoolExam = (m: MockScore) => !/모평|모의평가|수능|평가원/.test(m.name);

export const CSAT28: string = '2027-11-18';
export interface Step { label: string; date: string; value: number; school: boolean }
/** 지금부터 수능까지 같은 속도로 올린다고 볼 때 시험마다 나와야 하는 국·수·탐 평균 */
export function road(m: MockScore, target: number, drop: number): Step[] {
  const t = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
  const school = isSchoolExam(m), now = simpleMean(m), base = school ? now - drop : now;
  const a = t(m.date), b = t(CSAT28);
  const steps: [string, string, boolean][] = [['3월 학평', '2027-03-24', true], ['6월 모평', '2027-06-03', false], ['9월 모평', '2027-09-02', false], ['수능', CSAT28, false]];
  return [{ label: '지금', date: m.date, value: now, school },
    ...steps.filter(([, d]) => t(d) > a).map(([label, date, sch]) => ({ label, date, school: sch, value: Math.min(100, base + ((target - base) * (t(date) - a)) / (b - a) + (sch ? drop : 0)) }))];
}
export const cutSet = (id: string) => CUTS[id];
