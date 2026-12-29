// 정시: 목표까지 거리 → 대학별 가능성 → 대학 상세 계산 → 앞으로 필요한 점수
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { Seg, Sheet } from './ui';
import { Logo, Plan, f1, f2, short } from './Admission';
import { MIXED, UNIVS, type JungsiRule, type MixedUniv, type Univ } from '../data/univs';
import { CUTS, GRADE_CUTS, JYEARS, type CutKind, type CutUnit, type Field } from '../data/jungsi';
import { latestMock, minCheck, minText, mixedResult, okGrade } from '../lib/admission';
import { BASIS_TEXT, PCTS, TIERS, calc, forecast, isSchoolExam, minus, points, road, simpleMean, solo, tierOf, withPct, type Forecast, type Pct, type Point, type Tier } from '../lib/jungsi';
import type { MockScore, SchoolGrade } from '../types';

const VERDICT = { ok: '내신 넣어도 괜찮음', slight: '내신이 조금 불리', bad: '내신이 불리' };
/** 2028 시행계획에서 수능 100%만 확인한 곳 */
const MORE_100 = '서울과기대, 서경대, 삼육대, 한양대 ERICA, 전남대, 전북대, 강원대, 충북대, 제주대';
const KIND: Record<CutKind, string> = { '70': '70%컷', '80': '80%컷', avg: '평균', top80: '상위 80% 평균' };
const n0 = (n: number) => f1(n).replace('.0', '');
const gapText = (g: number) => (Math.abs(g) < 0.05 ? '딱 맞음' : g > 0 ? `${f1(g)}점 여유` : `${f1(-g)}점 부족`);

interface Pick { u: Univ | MixedUniv; mixed: MixedUniv | null; unit: CutUnit; ps: Point[]; last: Point; fc: Forecast; tier: Tier }
/** 내신을 점수로 넣는 대학은 만점자보다 뒤지는 만큼을 합격선에 얹는다 */
const extraOf = (mixed: MixedUniv | null, grades: SchoolGrade[]) => (mixed && mixed.csat > 0 ? mixedResult(mixed, grades).worth ?? 0 : 0);
function evalUnit(u: Univ | MixedUniv, mixed: MixedUniv | null, unit: CutUnit, m: MockScore, grades: SchoolGrade[]): Pick | null {
  const ps = points(u.jungsi, CUTS[u.id].basis, unit, m, extraOf(mixed, grades));
  if (!ps.length) return null;
  const last = ps[ps.length - 1];
  return { u, mixed, unit, ps, last, fc: forecast(ps)!, tier: tierOf(last.gap) };
}

type Mode = '0' | '3' | '5' | 'me';
export function JungsiSection() {
  const { state } = useStore();
  const [tab, setTab] = useState<'csat' | 'mixed'>('csat');
  const [field, setField] = useState<Field>('bio');
  const [mode, setMode] = useState<Mode>('0');
  const [own, setOwn] = useState<{ p: Partial<Record<Pct, number>>; eng?: number }>({ p: {} });
  const [open, setOpen] = useState<{ u: Univ | MixedUniv; mixed: MixedUniv | null; unit?: string } | null>(null);
  const grades = useMemo(() => state.grades ?? [], [state.grades]);
  const real = latestMock(state.mocks ?? []);
  const m = useMemo(() => real && (mode === 'me' ? withPct(real, own.p, own.eng) : minus(real, Number(mode))), [real, mode, own]);
  const { rows, none } = useMemo(() => {
    if (!m) return { rows: [], none: [] };
    const none: (Univ | MixedUniv)[] = [];
    const rows = (tab === 'csat' ? UNIVS.map((u) => ({ u, mixed: null })) : MIXED.map((u) => ({ u, mixed: u }))).flatMap(({ u, mixed }) => {
      const units = mixed?.csat === 0 ? [] : (CUTS[u.id]?.units ?? []).filter((x) => x.field === field && !x.unit.includes('다빈치'));
      const ps = units.flatMap((x) => evalUnit(u, mixed, x, m, grades) ?? []);
      // 최근 해 자료가 있는 모집단위 가운데 가장 낮은 곳을 대표로(중앙대는 서울캠퍼스만)
      const y = Math.max(...ps.map((p) => p.last.year));
      const best = ps.filter((p) => p.last.year === y).sort((a, b) => b.last.gap - a.last.gap)[0];
      if (!best) none.push(u);
      return best ?? [];
    }).sort((a, b) => b.last.gap - a.last.gap);
    return { rows, none };
  }, [tab, field, m, grades]);

  if (!real || !m) return (
    <section className="section" aria-label="정시"><h2>정시 · 대학 기준 수능</h2><div className="card"><p className="muted small">모의고사에 국어·수학·통합사회·통합과학 백분위를 넣으면 대학별 합격선까지 몇 점 남았는지 보여 줘요.</p></div></section>
  );
  const mean = simpleMean(m);
  const g = state.jungsiGoal;
  const gMixed = g?.mixed ? MIXED.find((x) => x.id === g.id) ?? null : null;
  const gu = gMixed ?? UNIVS.find((x) => x.id === g?.id) ?? MIXED.find((x) => x.id === g?.id) ?? UNIVS[0];
  const gUnit = CUTS[gu.id]?.units.find((x) => x.unit === g?.unit) ?? CUTS[gu.id]?.units[0] ?? CUTS.inha.units[0];
  const goal = evalUnit(gu, gMixed, gUnit, m, grades) ?? evalUnit(UNIVS[0], null, CUTS.inha.units[0], m, grades)!;
  const lo = Math.floor(Math.min(mean, ...rows.map((r) => r.fc.lo)) - 1), hi = 100;
  const openRow = (r: Pick) => setOpen({ u: r.u, mixed: r.mixed, unit: r.unit.unit });
  return (
    <section className="section" aria-label="정시">
      <h2>정시 · 대학 기준 수능</h2>
      <Seg value={mode} onChange={(v) => setMode(v)} label="점수 가정" options={[{ value: '0', label: isSchoolExam(real) ? '학평 그대로' : '시험 그대로' }, { value: '3', label: '3점 하락' }, { value: '5', label: '5점 하락' }, { value: 'me', label: '직접 조정' }]} />
      <p className="small muted">{mode === '0' ? `${real.name} 국·수·탐 평균 ${f1(mean)}점 기준이에요.${isSchoolExam(real) ? ' 학평에는 N수생이 없어서 수능에서는 더 낮게 나올 수 있어요.' : ''}`
        : mode === 'me' ? `점수를 움직이면 아래 결과가 모두 다시 계산돼요. 지금 평균 ${f1(mean)}점이에요.`
          : `N수생이 들어와 네 과목 백분위가 ${mode}점씩 떨어졌다고 가정했어요. 평균 ${f1(mean)}점이에요.`}</p>
      {mode === 'me' && <WhatIf m={m} real={real} own={own} setOwn={setOwn} />}

      <GoalCard goal={goal} m={m} onOpen={() => openRow(goal)} />
      <Ahead goal={goal} m={m} real={real} drop={mode === '3' || mode === '5' ? Number(mode) : 0} custom={mode === 'me'} />

      <h3 style={{ marginTop: 12 }}>대학별 가능성</h3>
      <div className="row wrap" style={{ gap: 8 }}>
        <Seg value={tab} onChange={setTab} label="정시 종류" options={[{ value: 'csat', label: '수능 100%' }, { value: 'mixed', label: '수능 + 내신' }]} />
        <Seg value={field} onChange={setField} label="계열" options={[{ value: 'bio', label: '생명·바이오' }, { value: 'chem', label: '화학' }, { value: 'free', label: '자유전공' }]} />
      </div>
      <p className="jt-key small muted"><span><i className="jt-k-me" />내 점수</span><span><i className="jt-k-dot" />최근 합격선</span><span><i className="jt-k-band" />2028 예상 구간</span></p>
      {TIERS.map((t) => {
        const xs = rows.filter((r) => r.tier === t.id);
        return xs.length > 0 && (
          <div key={t.id} className="jt-tier" role="group" aria-label={t.label}>
            <p><span className="strong">{t.label} {xs.length}곳</span> <span className="small muted">{t.desc}</span></p>
            <div className="card flush univ-list">
              {xs.map((r) => (
                <button key={r.u.id} className="univ-row jt-row" onClick={() => openRow(r)}>
                  <Logo id={r.u.id} />
                  <span className="univ-main">
                    <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="strong">{short(r.u.name)}</span><span className="spacer" /><span className="strong num jt-gap">{gapText(r.last.gap)}</span></span>
                    <Track lo={lo} hi={hi} mean={mean} r={r} />
                    <span className="small muted">{r.unit.unit} <span className="num">{n0(r.last.cut)}</span>{r.last.year !== 2026 && ` (${r.last.year}학년도)`}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {none.length > 0 && (
        <div className="jt-tier" role="group" aria-label="비교할 합격선 없음">
          <p><span className="strong">비교할 합격선 없음 {none.length}곳</span> <span className="small muted">이 계열이 없거나 백분위를 공개하지 않음</span></p>
          <div className="card flush univ-list">
            {none.map((u) => (
              <button key={u.id} className="univ-row" onClick={() => setOpen({ u, mixed: tab === 'mixed' ? (u as MixedUniv) : null })}>
                <Logo id={u.id} /><span className="univ-main"><span className="strong">{short(u.name)}</span><span className="small muted">{noneText(u, tab === 'mixed', field)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="small muted">대학마다 그 계열에서 합격선이 가장 낮은 모집단위를 보여 줘요. 안정·적정·소신·상향은 최근 합격선과의 차이로 나눈 이 앱의 기준이에요.{tab === 'csat'
        ? ` 이 밖에 ${MORE_100}도 2028 시행계획에서 수능 100%예요.`
        : ' 내신을 점수로 넣는 대학은 내신 손해를 합격선에 더했고, 서류로 평가하는 대학은 수능만 비교했어요. 여대는 뺐고, 출결은 만점으로 뒀어요.'}</p>
      {open && <JungsiSheet key={open.u.id} {...open} grades={grades} m={m} onClose={() => setOpen(null)} />}
    </section>
  );
}
function noneText(u: Univ | MixedUniv, mixed: boolean, field: Field) {
  if (mixed && (u as MixedUniv).csat === 0) return '학생부 100, 수능은 최저만';
  if (GRADE_CUTS[u.id]) return '등급 평균만 공개';
  const c = CUTS[u.id];
  if (!c) return '환산점수만 공개';
  return c.units.some((x) => x.field === field) ? '백분위 미공개' : '다른 계열만 자료 있음';
}

function Track({ lo, hi, mean, r }: { lo: number; hi: number; mean: number; r: Pick }) {
  const x = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100))}%`;
  const a = Math.max(lo, r.fc.lo), b = Math.min(hi, r.fc.hi);
  return (
    <span className="jt-track" role="img" aria-label={`내 점수 ${f1(mean)}, 합격선 ${f1(r.last.need)}, 예상 ${f1(r.fc.lo)}–${f1(r.fc.hi)}`} title={`합격선 ${f1(r.last.need)} · 2028 예상 ${f1(r.fc.lo)}–${f1(r.fc.hi)} · 내 점수 ${f1(mean)}`}>
      <span className="jt-band" style={{ left: x(a), width: `${((b - a) / (hi - lo)) * 100}%` }} />
      <span className="jt-dot" style={{ left: x(r.last.need) }} />
      <span className="jt-me" style={{ left: x(mean) }} />
    </span>
  );
}

type Own = { p: Partial<Record<Pct, number>>; eng?: number };
function WhatIf({ m, real, own, setOwn }: { m: MockScore; real: MockScore; own: Own; setOwn: (o: Own) => void }) {
  const eg = m.scores.eng?.grade;
  return (
    <div className="card jt-what">
      {PCTS.map(([k, l]) => {
        const v = m.scores[k]!.pct!, d = v - real.scores[k]!.pct!;
        return (
          <label key={k}><span>{l}</span>
            <input type="range" min={0} max={100} step={1} value={v} aria-label={`${l} 백분위`} onChange={(e) => setOwn({ ...own, p: { ...own.p, [k]: Number(e.target.value) } })} />
            <span className="num strong">{n0(v)}<span className="small muted">{d ? ` ${d > 0 ? '+' : '−'}${n0(Math.abs(d))}` : ''}</span></span>
          </label>
        );
      })}
      <div className="row wrap" style={{ gap: 12 }}>
        <label className="row" style={{ gap: 8 }}><span>영어</span>
          <select className="input" style={{ width: 'auto' }} aria-label="영어 등급" value={eg ?? ''} onChange={(e) => setOwn({ ...own, eng: Number(e.target.value) || undefined })}>
            {eg == null && <option value="">없음</option>}{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => <option key={x} value={x}>{x}등급</option>)}
          </select></label>
        <span className="spacer" /><button className="btn quiet small" onClick={() => setOwn({ p: {} })}>처음 점수로</button>
      </div>
    </div>
  );
}

function GoalCard({ goal, m, onOpen }: { goal: Pick; m: MockScore; onOpen: () => void }) {
  const { u, unit, last, fc } = goal;
  const mean = simpleMean(m);
  const c = calc(u.jungsi, m);
  const ones = solo(u.jungsi, CUTS[u.id].basis, m, last.mine - last.gap);
  const best = c && [...c.lines].filter((l) => l.eng == null).sort((a, b) => b.up - a.up)[0];
  return (
    <div className="card jt-goal">
      <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}><Logo id={u.id} /><div><p className="small muted">목표</p><p className="strong">{short(u.name)} {unit.unit}</p></div></div>
      <div className="jt-goal-grid">
        <div className="stack" style={{ gap: 6 }}>
          <p className="display num jt-big">{gapText(last.gap)}</p>
          <p className="small">{last.year}학년도 합격선 {f1(last.cut)}점, 내 점수 {f1(last.mine)}점이에요. {last.gap < 0 ? `국어·수학·탐구 백분위를 합쳐서 ${Math.ceil(-last.gap * 3 - 1e-9)}점 올리면 닿아요.` : '지금 점수를 지키면 돼요.'}</p>
          <p className="small muted">2028 예상 {f1(fc.lo)}–{f1(fc.hi)}점{fc.years < 2 && ' (한 해 자료로 어림)'}</p>
        </div>
        <CutChart r={goal} mean={mean} />
      </div>
      {last.gap < 0 && (
        <div>
          <p className="small strong">한 과목만으로 메우려면</p>
          <ul className="univ-subj">{ones.map((o) => <li key={o.key}><span>{o.label}</span><span className="muted num">지금 {n0(o.from)}</span><span className="num strong">{o.to == null ? '100점도 부족' : `${o.to}까지 +${n0(o.to - o.from)}`}</span></li>)}</ul>
        </div>
      )}
      {best && <p className="small">이 대학 반영 비율에서는 {best.label}가 가장 효율적이에요. 백분위를 5점 올리면 총점이 {f2(best.up)}점 올라요.</p>}
      <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={onOpen}>계산 자세히 보기</button>
    </div>
  );
}

function Ahead({ goal, m, real, drop, custom }: { goal: Pick; m: MockScore; real: MockScore; drop: number; custom: boolean }) {
  const target = Math.min(100, goal.fc.mid);
  const start = custom ? m : real, d = custom ? 0 : drop;
  const steps = road(start, target, d);
  const done = simpleMean(m) >= target;
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <h3>앞으로 받아야 할 점수</h3>
      <p className="small muted">2028 예상 합격선의 가운데인 {f1(target)}점까지 같은 속도로 올린다고 봤어요. 국·수·탐 평균 백분위예요.</p>
      <ol className="jt-road">
        {steps.map((s, i) => <li key={s.label}><span className="small muted">{s.label}</span><span className="num strong">{f1(done && i > 0 ? steps[0].value - (s.school ? 0 : d) : s.value)}</span></li>)}
      </ol>
      <p className="small">{done ? '지금 점수를 그대로 지키면 예상 합격선을 넘어요.' : `수능까지 평균 ${f1(target - simpleMean(m))}점, 과목을 합치면 ${Math.ceil((target - simpleMean(m)) * 3)}점을 더 올려야 해요. 안심하려면 ${f1(Math.min(100, goal.fc.hi))}점을 목표로 두세요.`}</p>
      <p className="tiny muted">예상은 공개된 합격선에 최근 해일수록 무게를 더 둔 어림이에요. 2028학년도부터 수능이 통합형으로 바뀌어 지난 백분위와 뜻이 조금 달라져요. 2027학년도 정시 결과가 나오면 다시 맞춰야 해요.</p>
    </div>
  );
}

/** 3개년 합격선과 2028 예상 구간. 내 국·수·탐 평균 눈금으로 맞춤 */
function CutChart({ r, mean }: { r: Pick; mean: number }) {
  const W = 340, H = 160, L = 26, R = 68, T = 24, B = 26;
  const vs = [mean, r.fc.lo, r.fc.hi, ...r.ps.map((p) => p.need)];
  const a = Math.min(...vs) - 0.5, b = Math.max(...vs) + 0.5;
  const x = (i: number) => L + ((W - L - R) * i) / 3, y = (v: number) => T + ((H - T - B) * (b - v)) / (b - a);
  const pts = r.ps.map((p) => ({ i: JYEARS.indexOf(p.year), v: p.need, year: p.year }));
  return (
    <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`합격선 ${pts.map((p) => `${p.year}학년도 ${f1(p.v)}`).join(', ')}, 2028 예상 ${f1(r.fc.lo)}에서 ${f1(r.fc.hi)}, 내 점수 ${f1(mean)}`}>
      {[...JYEARS.map(String), '2028 예상'].map((t, i) => <text key={t} x={x(i)} y={H - 6} textAnchor="middle">{t}</text>)}
      <line x1={L - 14} x2={W - R + 22} y1={y(mean)} y2={y(mean)} stroke="var(--ink-56)" strokeWidth={1.5} strokeDasharray="4 4" />
      <text x={W - R + 27} y={y(mean) + 4}>나 {f1(mean)}</text>
      <rect x={x(3) - 13} width={26} y={y(r.fc.hi)} height={y(r.fc.lo) - y(r.fc.hi)} rx={4} fill="var(--blue)" opacity={0.28}><title>{`2028 예상 ${f1(r.fc.lo)}–${f1(r.fc.hi)}`}</title></rect>
      <polyline fill="none" stroke="var(--blue)" strokeWidth={2} strokeLinejoin="round" points={pts.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} />
      {pts.map((p) => <g key={p.i}><circle cx={x(p.i)} cy={y(p.v)} r={5} fill="var(--blue)" stroke="var(--canvas)" strokeWidth={2} /><text className="val" x={x(p.i)} y={y(p.v) - 11} textAnchor="middle">{f1(p.v)}</text><circle cx={x(p.i)} cy={y(p.v)} r={18} fill="transparent"><title>{`${p.year}학년도 합격선 ${f1(p.v)}`}</title></circle></g>)}
    </svg>
  );
}

function JungsiSheet({ u, mixed, unit: first, grades, m, onClose }: { u: Univ | MixedUniv; mixed: MixedUniv | null; unit?: string; grades: SchoolGrade[]; m: MockScore; onClose: () => void }) {
  const { state, update } = useStore();
  const j = u.jungsi, set = mixed?.csat === 0 ? undefined : CUTS[u.id];
  const [name, setName] = useState(first ?? set?.units[0].unit);
  const unit = set?.units.find((x) => x.unit === name);
  const r = unit ? evalUnit(u, mixed, unit, m, grades) : null;
  const isGoal = state.jungsiGoal ? state.jungsiGoal.id === u.id && state.jungsiGoal.unit === name && !!state.jungsiGoal.mixed === !!mixed : u.id === 'inha' && name === CUTS.inha.units[0].unit;
  const mean = simpleMean(m), extra = extraOf(mixed, grades), gc = GRADE_CUTS[u.id];
  const s = m.scores, gradeMean = s.kor?.grade && s.math?.grade && s.eng?.grade && s.soc?.grade && s.sci?.grade ? (s.kor.grade + s.math.grade + s.eng.grade + (s.soc.grade + s.sci.grade) / 2) / 4 : null;
  return (
    <Sheet title={`${short(u.name)} 정시`} onClose={onClose}>
      <div className="stack jt-sheet" style={{ gap: 22 }}>
        <div>
          <p className="small muted">{j.track}{mixed ? ` · ${mixed.csat ? `수능 ${mixed.csat}, 학생부 ${mixed.rec}${mixed.extra ? `, ${mixed.extra}` : ''}` : '학생부 100, 수능은 최저만'}` : ' · 수능 100%'}</p>
          {mixed?.need && <p className="small strong">{mixed.need} 지원할 수 있어요.</p>}
          {r && <><p className="small" style={{ marginTop: 8 }}>{r.unit.unit}</p><p className="display num jt-big">{gapText(r.last.gap)}</p></>}
          {name && <button className="btn ghost small" disabled={isGoal} style={{ marginTop: 10 }} onClick={() => update((st) => { st.jungsiGoal = { id: u.id, unit: name, ...(mixed ? { mixed: true } : {}) }; })}>{isGoal ? '지금 목표예요' : '목표로 정하기'}</button>}
        </div>

        {set && (
          <div>
            <h3>모집단위</h3>
            <div className="jt-units" role="group" aria-label="모집단위">
              {set.units.map((x) => { const e = evalUnit(u, mixed, x, m, grades); return (
                <button key={x.unit} aria-pressed={x.unit === name} onClick={() => setName(x.unit)}><span>{x.unit}</span><span className="num muted">{e ? n0(e.last.cut) : '–'}</span><span className="num">{e ? gapText(e.last.gap) : '백분위 없음'}</span></button>
              ); })}
            </div>
          </div>
        )}

        {set && unit && (
          <div>
            <h3>3년 합격선</h3>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>학년도</th><th className="r">모집</th><th className="r">경쟁률</th><th className="r">충원</th><th className="r">합격선</th></tr></thead>
              <tbody>{[...JYEARS].reverse().map((y) => { const c = unit.y[y]; return (
                <tr key={y}><td className="num">{y}</td><td className="r num">{c?.n ?? '–'}</td><td className="r num">{c?.rate != null ? `${n0(c.rate)}:1` : '–'}</td><td className="r num">{c?.add ?? '–'}</td><td className="r num strong">{c?.cut != null ? <>{f2(c.cut)}<span className="tiny muted" style={{ display: 'block', fontWeight: 400 }}>{KIND[c.kind]}</span></> : <span className="muted">자료 없음</span>}</td></tr>
              ); })}</tbody>
            </table></div>
            {r && <CutChart r={r} mean={mean} />}
            {r && <p className="small">2028 예상 {f1(r.fc.lo)}–{f1(r.fc.hi)}점. 내 점수는 {mean >= r.fc.hi ? '구간보다 위예요.' : mean >= r.fc.lo ? '구간 안에 있어요.' : `구간 아래쪽까지 ${f1(r.fc.lo - mean)}점 남았어요.`}</p>}
            <p className="small muted">{unit.group && `최근 ${unit.group}군이에요. `}이 대학은 {BASIS_TEXT[set.basis]}으로 공개해서 내 점수도 같은 방식({r ? f1(r.last.mine) : '–'}점)으로 맞췄어요.{r && (Math.abs(r.last.need - r.last.cut) > 0.05) && ' 그래프는 국·수·탐 평균 눈금으로 옮긴 값이에요.'}{set.note && ` ${set.note}`}</p>
            {mixed?.cutNote && <p className="small muted">{mixed.cutNote}</p>}
          </div>
        )}
        {gc && (
          <div>
            <h3>{gc.year}학년도 등급 평균</h3>
            <ul className="univ-subj">{gc.units.map(([n, v]) => <li key={n}><span>{n}</span><span className="num strong">{f1(v)}등급</span></li>)}</ul>
            <p className="small muted">국·수·영·탐 등급의 평균만 공개해요.{gradeMean != null && ` 같은 방식으로 내 평균은 ${f2(gradeMean)}등급이에요.`}</p>
          </div>
        )}
        {!set && !gc && mixed?.csat !== 0 && <p className="small muted">이 대학은 대학 환산점수만 공개해서 백분위로 비교할 수 있는 합격선이 없어요. 내 점수가 어떻게 반영되는지는 아래에서 볼 수 있어요.</p>}

        {mixed?.csat !== 0 && <CalcTable rule={j} m={m} />}
        {r && set && r.last.gap < 0 && (
          <div>
            <h3>한 과목만으로 메우려면</h3>
            <ul className="univ-subj">{solo(j, set.basis, m, r.last.cut + extra).map((o) => <li key={o.key}><span>{o.label}</span><span className="muted num">지금 {n0(o.from)}</span><span className="num strong">{o.to == null ? '100점도 부족' : `${o.to}까지 +${n0(o.to - o.from)}`}</span></li>)}</ul>
          </div>
        )}
        {mixed && <RecordPart mixed={mixed} grades={grades} m={m} />}

        <div>
          <h3>출처</h3>
          {[...(set?.src ?? []), ...(gc?.src ?? [])].map((x) => <p key={x.label} className="small"><a className="link-btn small" href={x.url} target="_blank" rel="noreferrer">{x.label}</a></p>)}
          <Plan u={u} page={j.page} />
        </div>
      </div>
    </Sheet>
  );
}

function CalcTable({ rule, m }: { rule: JungsiRule; m: MockScore }) {
  const c = calc(rule, m);
  if (!c) return <p className="small muted">영어 등급까지 넣으면 이 대학 계산식으로 점수를 내 줘요.</p>;
  return (
    <div>
      <h3>이 대학 계산식{c.type ? ` · ${c.type}형이 유리` : ''}</h3>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>영역</th><th className="r">내 점수</th><th className="r">비중</th><th className="r">반영</th><th className="r">올리면</th></tr></thead>
        <tbody>
          {c.lines.map((l) => <tr key={l.label}><td>{l.label}{l.eng != null && <span className="tiny muted" style={{ display: 'block' }}>{l.eng}등급</span>}</td><td className="r num">{n0(l.pct)}</td><td className="r num">{n0(l.w)}%</td><td className="r num strong">{f2(l.point)}</td><td className="r num">{l.up > 0.004 ? `+${f2(l.up)}` : '–'}</td></tr>)}
          <tr><td className="strong">합계</td><td /><td className="r num">100%</td><td className="r num strong">{f2(c.total)}</td><td /></tr>
        </tbody>
      </table></div>
      <p className="small muted">100점 만점으로 바꾼 값이에요. ‘올리면’은 백분위 5점(영어는 한 등급)을 올렸을 때 합계가 오르는 폭이에요.</p>
      {c.engNote && <p className="small">{c.engNote}</p>}
      <p className="small muted">한국사: {rule.hist}</p>
      {rule.notes.map((n) => <p key={n} className="small muted">{n}</p>)}
    </div>
  );
}

function RecordPart({ mixed, grades, m }: { mixed: MixedUniv; grades: SchoolGrade[]; m: MockScore }) {
  const mr = mixedResult(mixed, grades), ok = okGrade(mixed), mc = mixed.min ? minCheck(mixed.min, m) : null;
  return (
    <div>
      <h3>내신 영향</h3>
      {mr.record?.avg != null && <p className="small">이 대학 방식 평균 {f2(mr.record.avg)}등급{mr.rate != null && `, 교과 점수 ${f1(mr.rate)} / 100`}</p>}
      {mr.verdict && <p className="small">{VERDICT[mr.verdict]}. 내신 만점자보다 총점 100점 중 {f2(mr.loss)}점 뒤지고, 국·수·탐 백분위 평균 약 {f1(mr.worth!)}점을 더 받아야 메워져요. 위의 차이에는 이 점수까지 들어 있어요.</p>}
      {ok != null && <p className="small muted">이 방식으로 평균 {f1(ok)}등급 안쪽이면 손해가 백분위 1점을 넘지 않아요.</p>}
      {mixed.record && !grades.length && <p className="small muted">내신을 넣으면 손해가 얼마인지 계산해 줘요.</p>}
      {mixed.looks && <p className="small">{mixed.looks}</p>}
      {!mr.verdict && mr.per10 != null && <p className="small muted">학생부 점수가 10% 깎일 때마다 백분위 약 {f1(mr.per10)}점을 더 받아야 해요.</p>}
      {mixed.recNote && <p className="small muted">{mixed.recNote}</p>}
      {mixed.scale === 'std' && mixed.csat > 0 && <p className="tiny muted">표준점수를 쓰는 대학이라 백분위 1점을 만점의 0.5%로 어림했어요.</p>}
      {mixed.min && <p className="small">{minText(mixed.min)}{mc && ` · 지금 ${mc.picked.map((x) => `${x.label} ${x.grade}`).join(', ')}로 ${mc.ok ? '충족' : '부족'}`}</p>}
    </div>
  );
}
