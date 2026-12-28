// 성취도 화면: 대학 기준으로 본 내신(수시)과 수능(정시)
import { useState } from 'react';
import { useStore } from '../store';
import { Seg, Sheet } from './ui';
import { MIXED, UNIVS, planUrl, type JungsiRule, type MixedUniv, type Univ } from '../data/univs';
import { jungsiResult, latestMock, minCheck, minText, mixedResult, okGrade, recordResult, simulate31, type SusiResult } from '../lib/admission';
import type { MockScore, SchoolGrade } from '../types';

const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const f2 = (n: number | null) => (n == null ? '–' : n.toFixed(2));
const short = (n: string) => n.replace('한국외국어대학교', '한국외대').replace('대학교', '대');
const Logo = ({ id }: { id: string }) => <span className="univ-logo"><img src={`${import.meta.env.BASE_URL}univs/${id}.webp`} alt="" loading="lazy" width={36} height={36} /></span>;
const Plan = ({ u, page }: { u: { name: string; file?: string }; page: number | null }) => (
  <p className="small"><a className="link-btn small" href={planUrl(u)} target="_blank" rel="noreferrer">2028 시행계획 원문{page ? ` (${page}쪽)` : ''}</a></p>
);
const gapText = (d: number) => (Math.abs(d) < 0.05 ? '딱 맞음' : d > 0 ? `${f1(d)}점 여유` : `${f1(-d)}점 부족`);
/** 합격선이 가장 낮은 모집단위 */
const lowest = (j: JungsiRule) => [...j.cuts].sort((a, b) => a.cut - b.cut)[0];

/* ---------- 수시 ---------- */
type Sim = 'now' | '2' | '1';
export function SusiSection() {
  const { state } = useStore();
  const [sim, setSim] = useState<Sim>('now');
  const [open, setOpen] = useState<Univ | null>(null);
  const real = state.grades ?? [];
  if (!real.length) return (
    <section className="section" aria-label="수시"><h2>수시 · 대학 기준 내신</h2><div className="card"><p className="muted small">위 성적 칸에 내신을 넣으면 대학마다 다른 방식으로 다시 계산해 줘요.</p></div></section>
  );
  const done31 = real.some((g) => g.term === '3-1');
  const grades = sim === 'now' || done31 ? real : simulate31(real, Number(sim));
  const mock = [...(state.mocks ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <section className="section" aria-label="수시">
      <h2>수시 · 대학 기준 내신</h2>
      <p className="small muted">학생부교과 전형에서 실제로 들어가는 과목만 골라 다시 낸 평균 등급이에요. 최저는 {mock ? `${mock.name} 등급으로` : '모의고사를 넣으면'} 확인해요.</p>
      {!done31 && <Seg value={sim} onChange={setSim} label="3학년 1학기 가정" options={[{ value: 'now', label: '지금까지' }, { value: '2', label: '3-1 전부 2등급' }, { value: '1', label: '3-1 전부 1등급' }]} />}
      <div className="card flush univ-list">
        {UNIVS.map((u) => {
          const r = recordResult(u.susi, grades), m = u.susi.min && minCheck(u.susi.min, mock);
          return (
            <button key={u.id} className="univ-row" onClick={() => setOpen(u)}>
              <Logo id={u.id} />
              <span className="univ-main"><span className="strong">{short(u.name)}</span><span className="small muted">{u.susi.track}</span></span>
              <span className="univ-val"><span className="strong num">{f2(r.avg)}</span><span className="small muted">{!u.susi.min ? '최저 없음' : !m ? '최저 미확인' : m.ok ? '최저 충족' : '최저 부족'}</span></span>
            </button>
          );
        })}
      </div>
      {open && <SusiSheet u={open} grades={grades} mock={mock} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Counted({ r }: { r: SusiResult }) {
  const out = [...r.parts.flatMap((p) => p.out), ...r.none];
  return (
    <>
      {r.parts.map((p) => (
        <div key={p.part.label}>
          <p className="small strong">{p.part.label}{p.part.weight > 0 && p.part.weight < 100 ? ` · ${p.part.weight}%` : ''} <span className="muted num">평균 {f2(p.avg)} · {p.used.length}과목 {p.credits}학점</span></p>
          <ul className="univ-subj">
            {p.used.map((x) => <li key={x.g.id}><span>{x.g.subject}</span><span className="muted num">{x.g.credits}학점</span><span className="num">{x.byAch ? `성취도 ${x.g.achieve}` : `${f1(x.eff).replace('.0', '')}등급`}</span></li>)}
          </ul>
        </div>
      ))}
      {out.length > 0 && <details><summary className="small">빠진 과목 {out.length}개</summary><ul className="univ-subj">{out.map((x, i) => <li key={i}><span>{x.g.subject}</span><span className="muted">{x.why}</span></li>)}</ul></details>}
    </>
  );
}

function SusiSheet({ u, grades, mock, onClose }: { u: Univ; grades: SchoolGrade[]; mock?: MockScore; onClose: () => void }) {
  const r = recordResult(u.susi, grades), min = u.susi.min, m = min && minCheck(min, mock);
  return (
    <Sheet title={`${short(u.name)} 수시`} onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="kv-row">
          <div><p className="small muted">대학 기준 평균 등급</p><p className="display num" style={{ fontSize: 30 }}>{f2(r.avg)}</p>{r.score != null && u.susi.max && <p className="small muted num">교과 점수 {f1(r.score)} / {u.susi.max}</p>}</div>
          <div><p className="small muted">{u.susi.track}</p><p>{u.susi.mix}</p></div>
        </div>
        <div>
          <p className="small strong">{minText(min)}</p>
          {m && <p className="small muted">{m.picked.map((x) => `${x.label} ${x.grade}`).join(', ')}{min!.sum ? `, 합 ${m.sum}` : ''}. {m.ok ? '지금 등급이면 충족해요.' : m.histFail ? '한국사 등급이 모자라요.' : min!.sum ? `${m.sum - min!.sum}등급 더 올려야 해요.` : '아직 모자라요.'}</p>}
          {min?.note && <p className="small muted">{min.note}</p>}
        </div>
        <Counted r={r} />
        {u.susi.note && <p className="small muted">{u.susi.note}</p>}
        <Plan u={u} page={u.susi.page} />
      </div>
    </Sheet>
  );
}

/* ---------- 정시 ---------- */
type Row = { u: Univ | MixedUniv; mixed: MixedUniv | null };
const VERDICT = { ok: '내신 넣어도 괜찮음', slight: '내신이 조금 불리', bad: '내신이 불리' };
/** 2028 시행계획에서 수능 100%만 확인한 곳 */
const MORE_100 = '서울과기대, 서경대, 삼육대, 한양대 ERICA, 전남대, 전북대, 강원대, 충북대, 제주대';

export function JungsiSection() {
  const { state } = useStore();
  const [tab, setTab] = useState<'csat' | 'mixed'>('csat');
  const [open, setOpen] = useState<Row | null>(null);
  const grades = state.grades ?? [];
  const mock = latestMock(state.mocks ?? []);
  if (!mock) return (
    <section className="section" aria-label="정시"><h2>정시 · 대학 기준 수능</h2><div className="card"><p className="muted small">모의고사에 국어·수학·통합사회·통합과학 백분위를 넣으면 대학별 합격선까지 몇 점 남았는지 보여 줘요.</p></div></section>
  );
  const mean = jungsiResult(UNIVS[0].jungsi, mock)!.mean;
  const rows: Row[] = tab === 'csat' ? UNIVS.map((u) => ({ u, mixed: null })) : MIXED.map((u) => ({ u, mixed: u }));
  return (
    <section className="section" aria-label="정시">
      <h2>정시 · 대학 기준 수능</h2>
      <p className="small muted">{mock.name} 국·수·탐 평균 백분위 <span className="strong num">{f1(mean)}</span>을 작년 합격선(70%컷)과 비교했어요. 학평은 N수생이 빠져서 실제 수능보다 높게 나오는 편이에요.</p>
      <Seg value={tab} onChange={setTab} label="정시 종류" options={[{ value: 'csat', label: '수능 100%' }, { value: 'mixed', label: '수능 + 내신' }]} />
      <div className="card flush univ-list">
        {rows.map((row) => {
          const { u, mixed } = row, j = u.jungsi;
          const low = lowest(j);
          const unit = low ? `${low.unit} ${f1(low.cut).replace('.0', '')}` : '합격선 자료 없음';
          const mr = mixed && mixedResult(mixed, grades);
          return (
            <button key={u.id} className="univ-row" onClick={() => setOpen(row)}>
              <Logo id={u.id} />
              <span className="univ-main">
                <span className="strong">{short(u.name)}</span>
                {mixed && <span className="small muted">{mixed.csat ? `수능 ${mixed.csat} + 학생부 ${mixed.rec}` : '학생부 100, 수능은 최저만'}</span>}
                {mixed?.csat !== 0 && <span className="small muted">{unit}</span>}
              </span>
              <span className="univ-val">
                <span className="strong num">{low ? gapText(mean - low.cut) : '–'}</span>
                {mixed && <span className="small muted">{mr!.verdict ? VERDICT[mr!.verdict] : mixed.how === 'review' ? '정성평가' : '점수표 미공개'}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="small muted">{tab === 'csat'
        ? `대학마다 합격선이 가장 낮은 자연계 모집단위 하나를 보여 줘요. 누르면 나머지도 나와요. 이 밖에 ${MORE_100}도 2028 시행계획에서 수능 100%예요. 부경대는 2027학년도까지 수능 100%이고 2028 원문은 아직 확인하지 못했어요.`
        : '합격선이 높은 대학부터예요. 점수 차이는 수능만 비교한 값이고, 내신 때문에 더 필요한 점수는 누르면 나와요. 여대는 뺐고, 출결은 미인정 결석이 없다고 보고 만점으로 뒀어요.'}</p>
      {open && <JungsiSheet row={open} grades={grades} mock={mock} mean={mean} onClose={() => setOpen(null)} />}
    </section>
  );
}

function JungsiSheet({ row: { u, mixed }, grades, mock, mean, onClose }: { row: Row; grades: SchoolGrade[]; mock: MockScore; mean: number; onClose: () => void }) {
  const j = u.jungsi, r = jungsiResult(j, mock)!;
  const mr = mixed && mixedResult(mixed, grades);
  const low = lowest(j), ok = mixed && okGrade(mixed);
  const m = mixed?.min ? minCheck(mixed.min, mock) : null;
  return (
    <Sheet title={`${short(u.name)} 정시`} onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <p className="small muted">{j.track} · {j.group}{/[가나다]$/.test(j.group) ? '군' : ''}{mixed ? ` · ${mixed.csat ? `수능 ${mixed.csat}, 학생부 ${mixed.rec}${mixed.extra ? `, ${mixed.extra}` : ''}` : '학생부 100, 수능은 최저만'}` : ' · 수능 100%'}</p>
        {mixed?.need && <p className="small strong">{mixed.need} 지원할 수 있어요.</p>}

        {mixed?.csat !== 0 && (
          <div>
            <p className="small strong">작년 합격선까지</p>
            {j.cuts.length ? (
              <ul className="univ-subj">
                {j.cuts.map((c) => <li key={c.unit + c.group}><span>{c.unit}</span><span className="muted num">{f1(c.cut)}</span><span className="num strong">{gapText(mean - c.cut)}</span></li>)}
              </ul>
            ) : <p className="small muted">공개된 작년 백분위 합격선이 없어요.</p>}
            {j.cuts.length > 0 && <p className="small muted">국·수·탐 평균 1점은 세 영역 백분위를 합쳐 3점이에요.</p>}
            {mixed?.cutNote && <p className="small muted">{mixed.cutNote}</p>}
          </div>
        )}

        {mixed && (
          <div>
            <p className="small strong">내신 영향</p>
            {mr!.record?.avg != null && <p className="small">이 대학 방식 평균 {f2(mr!.record.avg)}등급{mr!.rate != null && `, 교과 점수 ${f1(mr!.rate)} / 100`}</p>}
            {mr!.verdict && <p className="small">{VERDICT[mr!.verdict]}. 내신 만점자보다 총점 100점 중 {f2(mr!.loss)}점 뒤지고, 국·수·탐 백분위 평균 약 {f1(mr!.worth!)}점을 더 받아야 메워져요.{low && mr!.worth! >= 0.05 && ` ${low.unit} 기준으로 ${f1(low.cut + mr!.worth!)}점이 필요한 셈이에요.`}</p>}
            {ok != null && <p className="small muted">이 방식으로 평균 {f1(ok)}등급 안쪽이면 손해가 백분위 1점을 넘지 않아요.</p>}
            {mixed.record && !grades.length && <p className="small muted">내신을 넣으면 손해가 얼마인지 계산해 줘요.</p>}
            {mixed.looks && <p className="small">{mixed.looks}</p>}
            {!mr!.verdict && mr!.per10 != null && <p className="small muted">학생부 점수가 10% 깎일 때마다 백분위 약 {f1(mr!.per10)}점을 더 받아야 해요.</p>}
            {mixed.recNote && <p className="small muted">{mixed.recNote}</p>}
            {mixed.scale === 'std' && mixed.csat > 0 && <p className="tiny muted">표준점수를 쓰는 대학이라 백분위 1점을 만점의 0.5%로 어림했어요.</p>}
            {mixed.min && <p className="small">{minText(mixed.min)}{m && ` · 지금 ${m.picked.map((x) => `${x.label} ${x.grade}`).join(', ')}로 ${m.ok ? '충족' : '부족'}`}</p>}
          </div>
        )}

        {mixed?.csat !== 0 && (
          <div>
            <p className="small strong">수능 반영{r.type ? ` · ${r.type}형이 유리` : ''}</p>
            <ul className="univ-subj">{r.shares.map((s) => <li key={s.label}><span>{s.label}</span><span className="muted num">비중 {f1(s.w).replace('.0', '')}</span><span className="num">백분위 {f1(s.pct)}</span></li>)}</ul>
            <p className="small muted">대학 비율로 계산하면 {f1(r.weighted)}이에요.{r.eng && ` 영어 ${r.eng.grade}등급은 ${j.engMinus ? `${r.eng.value}점 감점` : `${r.eng.max}점 만점에 ${r.eng.value}점`}이에요.`} 한국사: {j.hist}</p>
            {j.notes.map((n) => <p key={n} className="small muted">{n}</p>)}
          </div>
        )}
        <Plan u={u} page={j.page} />
      </div>
    </Sheet>
  );
}
