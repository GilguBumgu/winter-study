// 2028 산출방식으로 내 점수 계산 + 전국 정시 입결(어디가 3개년) 검색
import { kindOf } from './ipsi';
import { CUTS } from '../data/jungsi';
import { HUM28, type HumPart } from '../data/hum28';
import { MORE, PLAN28, type Plan28, type Rec28 } from '../data/plan28';
import { MIXED, UNIVS, planUrl, type JungsiRule, type RecordRule } from '../data/univs';
import type { MockScore, SchoolGrade } from '../types';
import { recordResult } from './admission';
import { calc, myValue, simpleMean, tierOf, type Tier } from './jungsi';

/* ---------- 반영 방법 글 → 계산 ---------- */
type K = '국' | '수' | '영' | '탐' | '평' | '사' | '과';
const NAME: Record<K, string> = { 국: '국어', 수: '수학', 영: '영어', 탐: '탐구 1과목', 평: '탐구 2과목', 사: '통합사회', 과: '통합과학' };
export interface Slot { ks: K[]; w: number[] }
export function parseHow(how: string): Slot[] {
  return how.trim().split(/\s+/).map((t) => {
    const m = /^([국수영탐평사과]+):?([\d.]+(?:\/[\d.]+)*)$/.exec(t);
    if (!m) throw new Error(`반영 방법 오류: ${t}`);
    return { ks: [...m[1]] as K[], w: m[2].split('/').map(Number) };
  });
}
const pc = (w: number, all: number) => String(Math.round((w / all) * 1000) / 10);
/** 사람이 읽는 반영 비율. 총점이 100이 아닌 대학도 %로 */
export function howText(how: string): string[] {
  return how.split('|').map((h) => {
    const s = parseHow(h), all = s.reduce((n, x) => n + x.w.reduce((a, b) => a + b, 0), 0);
    return s.map((x) => (x.ks.length === 1 ? `${NAME[x.ks[0]]} ${pc(x.w[0], all)}%`
      : `${x.ks.map((k) => (k === '탐' || k === '평' ? '탐구' : NAME[k])).join('·')} 중 잘 본 ${x.w.length > 1 ? (new Set(x.w).size === 1 ? `${x.w.length}개 각 ${pc(x.w[0], all)}%` : `순서로 ${x.w.map((w) => pc(w, all)).join(' : ')}%`) : `1개 ${pc(x.w[0], all)}%`}`)).join(' + ');
  });
}

export interface PLine { label: string; w: number; pct: number; point: number }
export interface PCalc { lines: PLine[]; total: number; engNote: string | null }
/** 100점 만점으로 바꾼 내 점수. 표준점수 대학도 백분위로 어림한다. 필요한 과목 점수가 없으면 null */
export function calcPlan(p: Pick<Plan28, 'how' | 'eng' | 'engMax' | 'engMinus' | 'engBase'>, m: MockScore | undefined): PCalc | null {
  const s = m?.scores, kor = s?.kor?.pct, math = s?.math?.pct, soc = s?.soc?.pct, sci = s?.sci?.pct, eg = s?.eng?.grade;
  if (kor == null || math == null || soc == null || sci == null) return null;
  const engV = p.eng && !p.engMinus && eg != null ? ((p.eng[eg - 1] / (p.engMax ?? p.eng[0]) - (p.engBase ?? 0)) / (1 - (p.engBase ?? 0))) * 100 : null;
  const v: Record<K, number | null> = { 국: kor, 수: math, 영: engV, 탐: Math.max(soc, sci), 평: (soc + sci) / 2, 사: soc, 과: sci };
  let best: PCalc | null = null;
  for (const h of p.how.split('|')) {
    const raw: { k: K; w: number }[] = [];
    const used = new Set<K>();
    for (const x of parseHow(h)) {
      const ks = x.ks.filter((k) => v[k] != null && !used.has(k)).sort((a, b) => v[b]! - v[a]!);
      x.w.forEach((w, i) => { if (ks[i]) { raw.push({ k: ks[i], w }); if (x.ks.length > 1) used.add(ks[i]); } });
    }
    const all = raw.reduce((n, r) => n + r.w, 0);
    if (!all) continue;
    const lines = raw.map(({ k, w }) => ({ label: NAME[k], w: (w / all) * 100, pct: v[k]!, point: (v[k]! * w) / all }));
    const total = lines.reduce((n, l) => n + l.point, 0);
    if (!best || total > best.total) best = { lines, total, engNote: null };
  }
  if (!best) return null;
  const has = p.how.includes('영');
  best.engNote = p.engMinus && eg != null ? `영어 ${eg}등급: 총점에서 ${p.eng![eg - 1]}점 감점`
    : has && !p.eng ? '영어 등급표를 확인하지 못해 뺀 값' : has && eg == null ? '영어 등급이 없어 뺀 값' : null;
  return best;
}

export function recRule(r: Rec28): RecordRule {
  const by = r.ach ? 'mix' : 'rank';
  return {
    scope: r.sci ? ['kor', 'math', 'eng', 'sci'] : ['kor', 'math', 'eng', 'soc', 'sci'], max: 100,
    parts: [{ label: r.pick ? `상위 ${r.pick}과목` : '전 과목', kinds: { common: by, general: by, career: by, fusion: by }, weight: 100, table: r.t, ...(r.pick ? { pick: r.pick } : {}), ...(r.ach ? { achTable: r.ach, mixW: r.w ?? 0.8 } : {}) }],
  };
}
export const recScore = (r: Rec28, gs: SchoolGrade[]): number | null => (gs.length ? recordResult(recRule(r), gs).score : null);

/* ---------- 대학 이름 맞추기 ---------- */
const SPECIAL: Record<string, string> = { 한국외국어대학교: '한국외대' };
export const shortU = (name: string) => SPECIAL[name] ?? name.replace(/대학교/, '대');
const FULL: Record<string, string> = { 서울과기대: '서울과학기술대학교' };
export const planLink = (p: Plan28) => p.url ?? planUrl({ name: FULL[p.u] ?? p.u.replace(/대(?=$|\()/, '대학교') });
/** 분교·이원화 캠퍼스: 시행계획을 본교와 같이 쓰는 곳 */
const SAME: Record<string, string> = { '경기대(서울)': '경기대', '전남대(여수)': '전남대', '강원대(삼척)': '강원대', '신한대(동두천)': '신한대', '안양대(강화)': '안양대', '중앙대(다빈치)': '중앙대', '명지대(용인)': '명지대' };

export interface UnivPlan { plan: Plan28 | null; own: { id: string; name: string; rule: JungsiRule; url: string } | null; same: string | null }
export function planOf(u: string): UnivPlan {
  const x = UNIVS.find((a) => shortU(a.name) === u) ?? MIXED.find((a) => shortU(a.name) === u && a.csat > 0);
  const own = x ? { id: x.id, name: x.name, rule: x.jungsi, url: planUrl(x) } : null;
  const plan = PLAN28.find((a) => a.u === u) ?? null; // 자연계열 기준 값이 있으면 먼저 씀
  return plan || own || !SAME[u] ? { plan, own, same: null } : { ...planOf(SAME[u]), same: SAME[u] };
}
/** 먼저 넣어 둔 대학 규칙의 정시 비율을 글로 */
export function ruleText(r: JungsiRule): string[] {
  const N = { kor: '국어', math: '수학', eng: '영어', tam: '탐구' };
  if (r.order) return [`${r.order.of.map((k) => N[k]).join('·')} 중 잘 본 순서로 ${r.order.w.map((v) => Math.round((v / r.order!.w.reduce((a, b) => a + b, 0)) * 100)).join(' : ')}%`];
  return r.types.map((t) => {
    const all = t.kor + t.math + t.tam + (r.engMinus || !r.eng ? 0 : t.eng ?? 0), pct = (n: number) => Number(((n / all) * 100).toFixed(1));
    const w = (k: 'kor' | 'math' | 'tam') => {
      const base = N[k] + (k !== 'tam' ? '' : t.how === 'one' ? ' 잘 본 1과목' : t.how === 'half' ? ' 2과목 평균' : t.how === 'best73' ? '(잘 본 과목 70 : 30)' : t.how === 'best64' ? '(잘 본 과목 60 : 40)' : `(사회 ${pct(t.how[0])} : 과학 ${pct(t.how[1])})`);
      return `${base} ${pct(t[k])}%`;
    };
    const minus = r.engMinus || !t.eng || !r.eng;
    return `${r.types.length > 1 && t.name ? `${t.name}형: ` : ''}${[w('kor'), w('math'), ...(minus ? [] : [`영어 ${pct(t.eng!)}%`]), w('tam')].join(' + ')}${r.engMinus ? ', 영어는 감점' : !t.eng && r.eng ? ', 영어는 가산' : t.eng && !r.eng ? ', 영어 점수표 미공개' : ''}`;
  }).concat(r.swap ? [`${N[r.swap[0]]}·${N[r.swap[1]]} 중 잘 본 쪽에 큰 비율`] : [], r.types.length > 1 ? ['유리한 쪽 자동 적용'] : []);
}
/** 2028 원문으로 확인한 대학인지 */
export const has28 = (u: string) => { const p = planOf(u); return !!((p.plan && !p.plan.y27) || p.own); };
/** 화면에 쓰는 이름: 2028 산출방식 / 2027 산출방식 / 없음 */
export const ruleName = (u: string) => (has28(u) ? '2028 산출방식' : planOf(u).plan ? '2027 산출방식' : '');

/** 정시가 수능 100%(또는 수능 + 출결만)인지. 원문을 못 본 대학은 null */
export function csatOnly(u: string): boolean | null {
  const { plan, own } = planOf(u);
  if (plan) return !plan.extra || /^수능 [\d.]+% \+ 출결 [\d.]+%$/.test(plan.extra);
  return own ? UNIVS.some((x) => x.id === own.id) : null; // MIXED에만 있으면 학생부 반영 전형뿐
}
/** 학과 단위: 실기가 섞이는 예체능과 면접·체력검정이 붙는 학과를 뺀다 */
export function csatLine(l: JLine): boolean {
  if (csatOnly(l.u) !== true || fieldOf(l.h) === 'art' || /군사|국가안보|국방|사관/.test(l.h)) return false;
  return !MORE[l.u]?.test(l.h);
}
/* ---------- 계열별 반영 비율 ---------- */
export type Track = 'sci' | 'hum' | 'biz';
/** 인문·상경 비율. how가 없으면 전 계열 공통 */
export const humOf = (u: string) => HUM28[u] ?? HUM28[SAME[u] ?? ''] ?? null;
const BIZ = /경영|경제|회계|무역|통상|금융|물류|세무|보험|경상|상경|비즈니스/;
/** 학과에 맞는 반영 비율 계열(학과 이름으로 어림) */
export function trackOf(u: string, h: string): Track {
  const f = fieldOf(h), hum = humOf(u);
  if (!hum || (f !== 'hum' && !(f === 'free' && /인문|사회|경영|상경/.test(h) && !/자연|공학/.test(h)))) return 'sci';
  return hum.biz && (hum.biz.re ?? BIZ).test(h) ? 'biz' : 'hum';
}
/** 자연계열과 다른 인문·상경 비율만. 공통이거나 자료가 없으면 null */
export function humPlan(u: string, t: Track): (Pick<Plan28, 'how' | 'eng' | 'engMax' | 'engMinus' | 'engBase'> & Pick<HumPart, 'note'>) | null {
  const hum = humOf(u), x = t === 'biz' ? hum?.biz ?? hum : hum;
  if (t === 'sci' || !x?.how) return null;
  const { plan, own } = planOf(u), eng = x.eng ?? (plan ? plan.eng : own?.rule.eng);
  return { how: x.how, eng, note: x.note, ...(plan ? { engMinus: plan.engMinus, ...(x.eng ? {} : { engMax: plan.engMax, engBase: plan.engBase }) } : { engMinus: own?.rule.engMinus }) };
}
export function myTotal(u: string, m: MockScore | undefined, t: Track = 'sci'): PCalc | null {
  const h = humPlan(u, t);
  if (h) return calcPlan(h, m);
  const p = planOf(u);
  if (p.plan) return calcPlan(p.plan, m);
  if (!p.own || !m) return null;
  const c = calc(p.own.rule, m);
  return c && { lines: c.lines, total: c.total, engNote: c.engNote };
}

/* ---------- 정시 입결 ---------- */
/** [모집, 경쟁률, 충원, 50% 백분위, 70% 백분위, 영어 50% 등급, 영어 70% 등급] */
export type JCell = (number | null)[] | 0;
export interface RawJungsi { u: [string, string, (number | null)[], string][]; h: string[]; t: [string, 0 | 1 | 2][]; d: [number, number, string, number, JCell, JCell, JCell][] }
export interface JLine { key: string; u: string; region: string; h: string; group: string; track: string; elig: 0 | 1 | 2; years: [JCell, JCell, JCell] }
export interface JUniv { u: string; region: string; info: (number | null)[]; n: number; plan: boolean }
export interface JData { lines: JLine[]; univs: JUniv[]; regions: string[] }
export const JY = [2024, 2025, 2026] as const;
export const INFO: [string, string][] = [['연 등록금', '만원'], ['취업률', '%'], ['신입생 충원율', '%'], ['중도탈락률', '%'], ['재학생', '명'], ['전체 경쟁률', '대 1']];

export function parseJungsi(raw: RawJungsi): JData {
  const lines = raw.d.map(([u, h, group, t, ...years], i): JLine => ({ key: String(i), u: raw.u[u][0], region: raw.u[u][1], h: raw.h[h], group, track: raw.t[t][0], elig: raw.t[t][1], years: years as JLine['years'] }));
  // 대학 원문으로 확인한 합격선이 있으면 반올림된 공개값 대신 씀(대학별 화면과 같은 값)
  for (const x of [...UNIVS, ...MIXED]) for (const c of CUTS[x.id]?.units ?? []) {
    const same = lines.filter((l) => l.elig === 0 && l.u === shortU(x.name) && l.h === c.unit);
    if (same.length !== 1) continue;
    same[0].years = same[0].years.map((y, i) => { const v = c.y[JY[i]]; return y && v?.cut != null && v.kind === '70' && !v.basis ? [...y.slice(0, 4), v.cut, ...y.slice(5)] : y; }) as JLine['years'];
  }
  const n = new Map<string, number>();
  for (const l of lines) if (l.elig < 2) n.set(l.u, (n.get(l.u) ?? 0) + 1);
  return {
    lines, regions: ['서울', '경기·인천', '대전·충청', '강원', '전라', '대구·경북', '부산·울산·경남', '제주'],
    univs: raw.u.map(([u, region, info]) => ({ u, region, info, n: n.get(u) ?? 0, plan: has28(u) })),
  };
}
let cache: Promise<JData> | null = null;
export function loadJungsi(): Promise<JData> {
  cache ??= fetch(`${import.meta.env.BASE_URL}ipsi/jungsi.json`).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<RawJungsi>;
  }).then(parseJungsi).catch((e) => { cache = null; throw e; });
  return cache;
}

export interface JCut { year: number; cut: number; half: boolean }
/** 가장 최근 70% 백분위. 한 번도 없으면 50% */
export function cutOf(l: JLine): JCut | null {
  for (const at of [4, 3]) for (let i = 2; i >= 0; i--) { const y = l.years[i], c = y && y[at]; if (c != null && c !== 0) return { year: JY[i], cut: c, half: at === 3 }; }
  return null;
}
const FIELD: [string, RegExp][] = [
  ['bio', /생명|바이오|생물|(?<!자)유전공|유전체|미생물|의생|식품공|제약공/],
  ['med', /의예|치의|한의|수의|(?<!협)약학|간호|보건|임상|물리치료|방사선|치위생|응급구조|재활|작업치료|언어치료|안경광|(?<!창)의학/],
  ['art', /디자인|미술|회화|조소|음악|성악|피아노|관현악|작곡|국악|무용|체육|스포츠|연극|영화|연기|뮤지컬|애니|만화|웹툰|조형|공예|도예|패션|뷰티|태권|골프|사진|예술|실용음악|경호/],
  ['free', /자유전공|자율전공|무전공|광역|계열|자유학부|열린전공|혁신칼리지|학부대학/],
  ['sci', /공학|공과|과학부|화학|물리|수학|통계|컴퓨터|소프트웨어|전자|전기|기계|반도체|인공지능|AI|데이터|건축|토목|환경|에너지|신소재|재료|우주|항공|천문|지구|지질|대기|해양|산업|정보|로봇|자동차|농|축산|산림|조경|원예|식물|동물|식품|영양|게임|보안|드론|모빌리티|배터리|디스플레이|이차전지|스마트|수산|조선|안전|소방/],
];
/** 학과 이름으로 나눈 계열(어림) */
export function fieldOf(h: string): 'drug' | 'pharm' | 'bio' | 'med' | 'art' | 'free' | 'sci' | 'hum' {
  if (/^철학.*생명/.test(h)) return 'hum';
  const k = kindOf(h);
  if (k === 'drug' || k === 'pharm') return k;
  if (/자유전공|자율전공/.test(h)) return 'free';
  if (/사회과학|인문|언론|언어|문화|무역|통상|역사|복지|심리|부동산|마케팅|사관|국제|경영|경제|행정|정치|교육학/.test(h) && !/생명|공학|간호/.test(h)) return 'hum';
  return (FIELD.find(([, r]) => r.test(h))?.[0] ?? 'hum') as ReturnType<typeof fieldOf>;
}

export interface JQuery { field: string; region: string; group: string; elig: 'mine' | '1' | 'all'; text: string; sort: 'high' | 'low' | 'rate'; csat?: boolean }
export interface JHit { l: JLine; cut: JCut | null; mine: number | null; gap: number | null; tier: Tier | null }
/** 공개 방식이 확인된 대학은 그 방식대로, 나머지는 국·수·탐 평균 */
export function mineFor(u: string, m: MockScore | undefined, t: Track = 'sci'): number | null {
  if (!m) return null;
  const own = planOf(u).own, set = own && CUTS[own.id];
  if (own && set && (set.basis === 'ratio' || set.basis === 'ratioE')) {
    // 반영 비율로 평균을 내는 대학은 인문·상경 학과에 그 계열 비율을 쓴다
    const h = humPlan(u, t);
    if (h) return calcPlan(set.basis === 'ratio' ? { how: h.how.replace(/영[\d.]+/g, '').replace(/ +/g, ' ') } : h, m)?.total ?? simpleMean(m);
  }
  return own && set ? myValue(own.rule, m, set.basis) : simpleMean(m);
}
export function searchJ(d: JData, q: JQuery, m: MockScore | undefined): JHit[] {
  const words = q.text.replace(/대학교/g, '대').split(/\s+/).filter(Boolean);
  const memo = new Map<string, number | null>();
  const hits = d.lines.filter((l) => (!q.csat || csatLine(l)) && (!q.region || l.region === q.region) && (!q.group || l.group === q.group)
    && (q.elig === 'all' || (q.elig === '1' ? l.elig === 1 : l.elig < 2))
    && (q.field === 'all' || (q.field === 'rec' ? ['drug', 'bio'].includes(fieldOf(l.h)) : fieldOf(l.h) === q.field)) && words.every((w) => `${l.u} ${l.h} ${l.track}`.includes(w)))
    .map((l): JHit => {
      const cut = cutOf(l);
      const t = trackOf(l.u, l.h), k = `${l.u}|${t}`;
      if (!memo.has(k)) memo.set(k, mineFor(l.u, m, t));
      const mine = memo.get(k)!;
      const gap = cut && mine != null ? mine - cut.cut : null;
      return { l, cut, mine, gap, tier: gap == null ? null : tierOf(gap) };
    });
  const rate = (h: JHit) => { const y = h.l.years[2]; return (y && y[1]) || 999; };
  const first = (h: JHit) => Number(q.field === 'rec' && fieldOf(h.l.h) !== 'drug'); // 추천은 제약·신약 먼저
  return hits.sort((a, b) => first(a) - first(b) || (q.sort === 'rate' ? rate(a) - rate(b) : !a.cut || !b.cut ? Number(!a.cut) - Number(!b.cut) : q.sort === 'low' ? a.cut.cut - b.cut.cut : b.cut.cut - a.cut.cut) || a.l.u.localeCompare(b.l.u));
}
