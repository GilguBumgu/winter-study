// 대학별 계산: 수시(학생부교과)에 들어가는 과목 고르기·평균 등급, 정시 백분위와 작년 컷 비교, 수능 최저 확인
import type { By, Five, JungsiRule, MixedUniv, RecordRule, SusiPart, SusiRule } from '../data/univs';
import type { GradeGroup, MockScore, SchoolGrade } from '../types';
import { kindOf } from './grades';

const ACH = ['A', 'B', 'C', 'D', 'E'];
const ONE_FIVE: Five = [1, 2, 3, 4, 5];

export interface Used { g: SchoolGrade; /** 계산에 쓴 등급(1–5, 석차+성취도를 섞으면 소수) */ eff: number; /** 성취도로 반영됨 */ byAch: boolean; point?: number }
export interface PartResult { part: SusiPart; used: Used[]; out: { g: SchoolGrade; why: string }[]; avg: number | null; point: number | null; credits: number }
export interface SusiResult { parts: PartResult[]; avg: number | null; score: number | null; none: { g: SchoolGrade; why: string }[] }

function read(g: SchoolGrade, by: By, p: SusiPart): Used | null {
  const sci = g.group === 'soc' || g.group === 'sci';
  const as = p.achAs ?? ONE_FIVE;
  const a = g.achieve ? as[ACH.indexOf(g.achieve)] : null;
  const r = g.grade ?? null;
  const pt = (n: number) => p.table?.[n - 1];
  const at = (n: number) => (p.achTable ?? p.table)?.[n - 1];
  const rank = () => (r == null ? null : { g, eff: r, byAch: false, point: pt(r) });
  const ach = () => (a == null ? null : { g, eff: a, byAch: true, point: at(a) });
  const best = () => (a != null && (r == null || a < r) ? ach() : rank());
  const mix = () => {
    if (r == null || a == null) return rank();
    const w = p.mixW ?? 0.8;
    return { g, eff: r * w + a * (1 - w), byAch: false, point: p.table && pt(r)! * w + at(a)! * (1 - w) };
  };
  switch (by) {
    case 'rank': return rank();
    case 'ach': return ach();
    case 'rankOrAch': return rank() ?? ach();
    case 'best': return best();
    case 'bestIfRank': return r == null ? null : best();
    case 'bestSci': return sci ? best() : rank(); // 국·수·영은 석차등급만
    case 'mixSci': return sci ? ach() : mix();
    case 'mix': return mix();
  }
}

const better = (x: Used, y: Used) => x.eff - y.eff || y.g.credits - x.g.credits;
const wavg = (xs: Used[], f: (u: Used) => number) => {
  const c = xs.reduce((n, u) => n + u.g.credits, 0);
  return c ? xs.reduce((n, u) => n + f(u) * u.g.credits, 0) / c : null;
};
/** 교과별 비율이 있으면 교과 평균을 그 비율로, 없으면 전부 학점으로 가중 */
function partAvg(xs: Used[], p: SusiPart, f: (u: Used) => number): number | null {
  if (!p.groupW) return wavg(xs, f);
  let sum = 0, w = 0;
  for (const [gr, k] of Object.entries(p.groupW) as [GradeGroup, number][]) {
    const v = wavg(xs.filter((u) => u.g.group === gr), f);
    if (v != null) { sum += v * k; w += k; }
  }
  return w ? sum / w : null;
}

export function recordResult(rule: RecordRule, grades: SchoolGrade[]): SusiResult {
  const none: SusiResult['none'] = [];
  const pool = grades.filter((g) => {
    if (rule.scope === 'all') {
      if (g.group !== 'etc' || g.grade != null) return true;
      none.push({ g, why: '석차등급 없음' }); return false;
    }
    if (rule.scope.includes(g.group) || (rule.hist && g.subject.replace(/\s/g, '').startsWith('한국사'))) return true;
    none.push({ g, why: '반영 교과 아님' }); return false;
  });
  const seen = new Set<string>();
  const parts = rule.parts.map((part): PartResult => {
    const out: PartResult['out'] = [];
    let used: Used[] = [];
    for (const g of pool) {
      const by = part.kinds[kindOf(g)];
      if (!by) continue;
      seen.add(g.id);
      const u = read(g, by, part);
      if (u) used.push(u); else out.push({ g, why: by === 'ach' ? '성취도 없음' : '석차등급 없음' });
    }
    used.sort(better);
    const cut = (xs: Used[], why: string) => { const s = new Set(xs); used = used.filter((u) => !s.has(u)); out.push(...xs.map((u) => ({ g: u.g, why }))); };
    if (part.cap) cut(used.filter((u) => kindOf(u.g) === part.cap!.kind).slice(part.cap.n), `상위 ${part.cap.n}과목 밖`);
    for (const d of part.drop ?? []) {
      const xs = used.filter((u) => d.groups.includes(u.g.group));
      cut(xs.slice(Math.max(0, xs.length - d.n)), '낮은 과목이라 빠짐');
    }
    if (part.pick) cut(used.slice(part.pick), `상위 ${part.pick}과목 밖`);
    return { part, used, out, avg: partAvg(used, part, (u) => u.eff), point: part.table ? partAvg(used, part, (u) => u.point!) : null, credits: used.reduce((n, u) => n + u.g.credits, 0) };
  });
  for (const g of pool) if (!seen.has(g.id)) none.push({ g, why: '반영 안 하는 과목 종류' });

  // 아직 과목이 없는 부분은 빼고 나머지 비율로 계산
  const live = parts.filter((p) => p.part.weight > 0 && p.avg != null);
  const w = live.reduce((n, p) => n + p.part.weight, 0);
  const mixBy = (f: (p: PartResult) => number) => (w ? live.reduce((n, p) => n + f(p) * p.part.weight, 0) / w : null);
  const avg = mixBy((p) => p.avg!);
  let score: number | null = null;
  if (rule.formula === 'sogang') {
    if (avg != null && parts[1].point != null) score = (5 - avg) * 200 + parts[1].point;
  } else if (rule.bands) {
    const band = (a: number) => rule.bands!.find(([hi]) => Math.round(a * 100) / 100 <= hi + 1e-9)![1];
    if (!parts[0].part.groupW) score = avg == null ? null : band(avg);
    else if (parts[0].used.length) {
      let s = 0, k = 0;
      for (const [gr, v] of Object.entries(parts[0].part.groupW!) as [GradeGroup, number][]) {
        const a = wavg(parts[0].used.filter((u) => u.g.group === gr), (u) => u.eff);
        if (a != null) { s += band(a) * v; k += v; }
      }
      score = k ? s / k : null;
    }
  } else if (live.length && live.every((p) => p.point != null)) score = mixBy((p) => p.point!);
  return { parts, avg, score, none };
}

export interface MinCheck { ok: boolean; picked: { label: string; grade: number }[]; sum: number; histFail: boolean }
/** 모의고사 등급으로 수능 최저 확인. 필요한 영역 등급이 모자라면 null */
export function minCheck(min: NonNullable<SusiRule['min']>, m: MockScore | undefined): MinCheck | null {
  if (!m) return null;
  const s = m.scores;
  const xs: { label: string; grade: number }[] = [];
  const add = (label: string, g?: number) => { if (g != null) xs.push({ label, grade: g }); };
  add('국어', s.kor?.grade); add('수학', s.math?.grade); add('영어', s.eng?.grade);
  if (min.five) { add('통합사회', s.soc?.grade); add('통합과학', s.sci?.grade); } else {
    const t = [s.soc?.grade, s.sci?.grade].filter((g): g is number => g != null);
    if (t.length) add('탐구', Math.min(...t));
  }
  if (min.withHist) add('한국사', s.hist?.grade);
  if (xs.length < min.n || (min.hist != null && s.hist?.grade == null)) return null;
  const picked = xs.sort((a, b) => a.grade - b.grade).slice(0, min.n);
  const sum = picked.reduce((n, x) => n + x.grade, 0);
  const histFail = min.hist != null && s.hist!.grade! > min.hist;
  return { ok: !histFail && (min.each != null ? picked.every((x) => x.grade <= min.each!) : sum <= min.sum!), picked, sum, histFail };
}
export function minText(min: SusiRule['min']): string {
  if (!min) return '수능 최저 없음';
  const base = min.each != null ? `${min.n}개 영역 각 ${min.each}등급 이내` : `${min.n}개 영역 등급 합 ${min.sum} 이내`;
  return `${base}${min.hist != null ? `, 한국사 ${min.hist}등급 이내` : ''}`;
}

export interface JungsiResult {
  /** 국·수·탐(사·과 평균) 단순 평균 백분위. 컷과 비교하는 값 */
  mean: number;
  /** 대학 비율로 가중한 국·수·탐 백분위(영어를 순위에 넣는 대학은 영어 포함) */
  weighted: number;
  type?: string;
  shares: { label: string; pct: number; w: number }[];
  eng: { grade: number; value: number; max: number } | null;
}
export function jungsiResult(r: JungsiRule, m: MockScore | undefined): JungsiResult | null {
  const s = m?.scores;
  const kor = s?.kor?.pct, math = s?.math?.pct, soc = s?.soc?.pct, sci = s?.sci?.pct;
  if (kor == null || math == null || soc == null || sci == null) return null;
  const mean = (kor + math + (soc + sci) / 2) / 3;
  const eg = s!.eng?.grade;
  const eng = eg != null && r.eng ? { grade: eg, value: r.eng[eg - 1], max: r.eng[0] } : null;
  const total = (xs: JungsiResult['shares']) => { const w = xs.reduce((n, x) => n + x.w, 0); return xs.reduce((n, x) => n + x.pct * x.w, 0) / w; };
  if (r.order) {
    if (!eng) return null;
    const v = { kor, math, eng: eng.value, tam: Math.max(soc, sci) };
    const L = { kor: '국어', math: '수학', eng: '영어', tam: '탐구' };
    const shares = [...r.order.of].sort((a, b) => v[b] - v[a]).map((k, i) => ({ label: L[k], pct: v[k], w: r.order!.w[i] }));
    return { mean, weighted: total(shares), shares, eng };
  }
  let best: JungsiResult | null = null;
  for (const t of r.types) {
    const hi = Math.max(soc, sci), lo = Math.min(soc, sci);
    const one = { label: soc >= sci ? '통합사회' : '통합과학', pct: hi };
    let tam: JungsiResult['shares'];
    let w = { kor: t.kor, math: t.math, tam: t.tam };
    const tamPct = t.how === 'one' ? hi : t.how === 'half' ? (soc + sci) / 2 : t.how === 'best73' ? hi * 0.7 + lo * 0.3 : t.how === 'best64' ? hi * 0.6 + lo * 0.4 : (soc * t.how[0] + sci * t.how[1]) / (t.how[0] + t.how[1]);
    if (r.swap) {
      const [a, b] = r.swap; const v = { kor, math, tam: tamPct };
      const big = Math.max(w[a], w[b]), small = Math.min(w[a], w[b]);
      w = { ...w, [a]: v[a] >= v[b] ? big : small, [b]: v[a] >= v[b] ? small : big };
    }
    if (t.how === 'one') tam = [{ ...one, w: w.tam }];
    else {
      const [x, y] = t.how === 'half' ? [1, 1] : t.how === 'best73' ? (soc >= sci ? [7, 3] : [3, 7]) : t.how === 'best64' ? (soc >= sci ? [6, 4] : [4, 6]) : t.how;
      tam = [{ label: '통합사회', pct: soc, w: (w.tam * x) / (x + y) }, { label: '통합과학', pct: sci, w: (w.tam * y) / (x + y) }];
    }
    const shares = [{ label: '국어', pct: kor, w: w.kor }, { label: '수학', pct: math, w: w.math }, ...tam];
    const x: JungsiResult = { mean, weighted: total(shares), shares, eng, ...(t.name ? { type: t.name } : {}) };
    if (!best || x.weighted > best.weighted) best = x;
  }
  return best;
}

/** 표준점수를 쓰는 대학에서 백분위 1점의 값(만점 대비 %). 70~85 백분위 구간의 학평 성적에서 어림한 값 */
export const STD_PER_PCT = 0.5;
export interface MixedResult {
  record: SusiResult | null;
  /** 교과 점수(100점 만점으로 바꾼 값) */
  rate: number | null;
  /** 전형 총점 100점에서 내신으로 잃는 점수 */
  loss: number | null;
  /** 그만큼을 수능 국·수·탐 백분위로 바꾸면 몇 점 */
  worth: number | null;
  /** 학생부 점수 10%가 수능 백분위 몇 점인지 */
  per10: number | null;
  verdict: 'ok' | 'slight' | 'bad' | null;
}
/** 국·수·탐 백분위 1점이 전형 총점 100점에서 몇 점인지 */
export function pointPerPct(u: MixedUniv): number {
  const t = u.jungsi.types[0];
  const kmt = t.kor + t.math + t.tam;
  return (u.csat / 100) * (kmt / (kmt + (t.eng ?? 0))) * (u.scale === 'std' ? STD_PER_PCT : 1);
}
export function mixedResult(u: MixedUniv, grades: SchoolGrade[]): MixedResult {
  const per = pointPerPct(u);
  const per10 = per > 0 ? (u.rec * 0.1) / per : null;
  const record = u.record ? recordResult(u.record, grades) : null;
  if (!record || record.score == null || !u.record!.max) return { record, rate: null, loss: null, worth: null, per10, verdict: null };
  const rate = (record.score / u.record!.max) * 100;
  const loss = ((100 - rate) / 100) * u.rec;
  const worth = loss / per;
  return { record, rate, loss, worth, per10, verdict: worth < 1 ? 'ok' : worth < 3 ? 'slight' : 'bad' };
}

/** 3학년 1학기를 전부 g등급으로 받았다고 보는 가짜 과목(국·수·영·사 4학점씩, 과학 4학점 2과목 = 24학점) */
export function simulate31(grades: SchoolGrade[], g: number): SchoolGrade[] {
  if (grades.some((x) => x.term === '3-1')) return grades;
  const mk = (group: GradeGroup, n: string): SchoolGrade => ({ id: `sim-${n}`, term: '3-1', subject: `3-1 ${n} 예상`, group, kind: 'general', credits: 4, grade: g, achieve: g <= 1 ? 'A' : 'B' });
  return [...grades, mk('kor', '국어'), mk('math', '수학'), mk('eng', '영어'), mk('soc', '사회'), mk('sci', '과학①'), mk('sci', '과학②')];
}

/** 전 과목이 g등급일 때 교과 점수(100점 만점) */
function flatRate(r: RecordRule, g: number): number | null {
  if (r.bands) return (r.bands.find(([hi]) => g <= hi + 1e-9)![1] / r.max!) * 100;
  const at = (t: Five) => { const i = Math.min(4, Math.floor(g)); return t[i - 1] + (t[i] - t[i - 1]) * (g - i); };
  const p = r.parts[0];
  if (!p.table) return null;
  const w = p.achTable ? p.mixW ?? 0.8 : 1;
  return ((at(p.table) * w + (p.achTable ? at(p.achTable) * (1 - w) : 0)) / r.max!) * 100;
}
/** 내신 손해가 백분위 1점 안쪽인 가장 낮은 평균 등급(0.1 단위) */
export function okGrade(u: MixedUniv): number | null {
  if (!u.record?.max) return null;
  const need = 100 - (pointPerPct(u) / u.rec) * 100;
  let ok: number | null = null;
  for (let i = 10; i <= 50; i++) { const v = flatRate(u.record, i / 10); if (v == null) return null; if (v >= need) ok = i / 10; else break; }
  return ok;
}
/** 국·수·사·과 백분위가 다 있는 가장 최근 시험 */
export function latestMock(ms: MockScore[]): MockScore | undefined {
  return [...ms].sort((a, b) => b.date.localeCompare(a.date)).find((m) => (['kor', 'math', 'soc', 'sci'] as const).every((k) => m.scores[k]?.pct != null));
}
