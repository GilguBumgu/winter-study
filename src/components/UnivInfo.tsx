// 대학 찾기: 정시 검색(전국 3개년 백분위), 대학별 2028 산출방식·정시 결과·학교 정보, 2028 대입 일정과 모집인원
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { Seg, Sheet } from './ui';
import { ULogo } from './ULogo';
import { KCUE_URL, SCHEDULE28, TOTAL28, TYPE28 } from '../data/admission28';
import { BALANCE, DOCTOR28, ESSAY28, LOCAL, RECRUIT28 } from '../data/recruit28';
import { MIXED, UNIVS, type RecordRule } from '../data/univs';
import { latestMock, minText } from '../lib/admission';
import { TIERS, simpleMean, tierOf, type Tier } from '../lib/jungsi';
import { INFO, JY, csatOnly, cutOf, howText, loadJungsi, mineFor, myTotal, planLink, ruleText, planOf, recScore, searchJ, trackOf, fieldOf, humOf, humPlan, type Track, type JData, type JHit, type JLine, type JQuery } from '../lib/plan';
import type { MockScore } from '../types';

const f1 = (n: number | null | undefined) => (n == null ? '–' : n.toFixed(1));
const n0 = (n: number) => f1(n).replace('.0', '');
const num = (n: number) => n.toLocaleString();
const gapText = (g: number) => (Math.abs(g) < 0.05 ? '딱 맞음' : g > 0 ? `${f1(g)}점 여유` : `${f1(-g)}점 부족`);
const LABEL = Object.fromEntries(TIERS.map((t) => [t.id, t.label])) as Record<Tier, string>;
const UNIT = { std: '표준점수', pct: '백분위', grade: '등급 점수' };
const PAGE = 40;

export function useJungsi() {
  const [data, setData] = useState<JData | null>(null);
  const [err, setErr] = useState(false);
  const load = () => { setErr(false); loadJungsi().then(setData, () => setErr(true)); };
  useEffect(load, []);
  return { data, err, load };
}
const useMock = () => { const { state } = useStore(); return latestMock(state.mocks ?? []); };

/* ---------- 정시 검색 ---------- */
const FIELDS = [
  { value: 'rec', label: '추천' }, { value: 'drug', label: '제약·신약' }, { value: 'bio', label: '생명·바이오' }, { value: 'pharm', label: '약학과' }, { value: 'sci', label: '자연·공학' }, { value: 'med', label: '의약·보건' }, { value: 'free', label: '자유전공' },
  { value: 'hum', label: '인문·사회' }, { value: 'art', label: '예체능' }, { value: 'all', label: '전체' },
];
export const CSAT_OPT: { value: 'all' | 'csat'; label: string }[] = [{ value: 'all', label: '정시 전체' }, { value: 'csat', label: '수능 100%' }];
export function JungsiFind() {
  const { data, err, load } = useJungsi();
  const m = useMock();
  const [q, setQ] = useState<JQuery>({ field: 'rec', region: '', group: '', elig: 'mine', text: '', sort: 'high' });
  const [tiers, setTiers] = useState<Tier[]>(['fit', 'try']);
  const [max, setMax] = useState(PAGE);
  const [open, setOpen] = useState<JHit | null>(null);
  const set = (p: Partial<JQuery>) => { setQ({ ...q, ...p }); setMax(PAGE); };
  const hits = useMemo(() => (data ? searchJ(data, q, m) : []), [data, q, m]);
  if (err) return <div className="card row wrap"><p>정시 자료 불러오기 실패 · 인터넷 확인</p><button className="btn small" onClick={load}>다시 불러오기</button></div>;
  if (!data) return <div className="card" aria-busy="true"><p className="muted">정시 자료 불러오는 중</p></div>;
  const list = !m || !tiers.length ? hits : hits.filter((h) => h.tier && tiers.includes(h.tier));
  const toggle = (t: Tier) => { setTiers(tiers.includes(t) ? tiers.filter((x) => x !== t) : [...tiers, t]); setMax(PAGE); };
  return (
    <section className="section" aria-label="정시 검색">
      <p className="small muted">{m ? <>{m.name} 국·수·탐 평균 백분위 <span className="strong num">{f1(simpleMean(m))}</span> 기준</> : '모의고사 백분위 입력 시 판정 표시'}</p>
      <Seg value={q.csat ? 'csat' : 'all'} onChange={(v) => set({ csat: v === 'csat' })} label="정시 반영 방식" options={CSAT_OPT} />
      {q.csat && <p className="small muted">2028 정시가 수능 100% 또는 수능 + 출결뿐인 대학 {data.univs.filter((u) => csatOnly(u.u)).length}곳(인제대만 2027 기준) · 실기 있는 예체능과 면접 있는 학과 제외 · 원문 미확보 {data.univs.filter((u) => csatOnly(u.u) == null).length}곳은 확인 전이라 빠짐</p>}
      <Seg value={q.field} onChange={(field) => set({ field })} label="계열" options={FIELDS} />
      {q.field === 'rec' && <p className="small muted">추천 = 제약·신약 먼저, 이어서 생명·바이오 · 약학과는 따로 · 다른 계열은 옆에서 선택</p>}
      <div className="find-form">
        <label className="field wide">대학·학과 이름<input className="input" type="search" value={q.text} placeholder="예: 부산대 생명" onChange={(e) => set({ text: e.target.value })} /></label>
        <label className="field">지역<select className="input" value={q.region} onChange={(e) => set({ region: e.target.value })}><option value="">전국</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">군<select className="input" value={q.group} onChange={(e) => set({ group: e.target.value })}><option value="">가·나·다 전체</option>{['가', '나', '다'].map((g) => <option key={g} value={g}>{g}군</option>)}</select></label>
        <label className="field">자격<select className="input" value={q.elig} onChange={(e) => set({ elig: e.target.value as JQuery['elig'] })}><option value="mine">지원 가능 전체</option><option value="1">지역인재만(부울경)</option><option value="all">특별전형 포함</option></select></label>
        <label className="field">순서<select className="input" value={q.sort} onChange={(e) => set({ sort: e.target.value as JQuery['sort'] })}><option value="high">합격선 높은 순</option><option value="low">합격선 낮은 순</option><option value="rate">경쟁률 낮은 순</option></select></label>
      </div>
      {m && (
        <div className="tiers" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} role="group" aria-label="판정">
          {TIERS.map((t) => <button key={t.id} aria-pressed={tiers.includes(t.id)} onClick={() => toggle(t.id)}><span>{t.label}</span><span className="num tiny">{hits.filter((h) => h.tier === t.id).length}</span></button>)}
        </div>
      )}
      <p className="small muted" aria-live="polite">{list.length ? `${num(list.length)}개` : '조건에 맞는 학과 없음'}</p>
      {list.length > 0 && (
        <div className="card flush univ-list">
          {list.slice(0, max).map((h) => (
            <button key={h.l.key} className="univ-row hit" onClick={() => setOpen(h)}>
              <ULogo u={h.l.u} />
              <span className="univ-main">
                <span className="strong">{h.l.u} {h.l.h}</span>
                <span className="small muted">{[h.l.group && `${h.l.group}군`, h.l.track, h.l.region].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="univ-val">
                <span className="strong">{h.tier ? LABEL[h.tier] : ''}</span>
                <span className="small num">{h.cut ? `${h.cut.half ? '50%' : '합격선'} ${f1(h.cut.cut)}` : '백분위 비공개'}</span>
                {h.cut && h.cut.year !== 2026 && <span className="tiny muted num">{h.cut.year}학년도</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      {list.length > max && <button className="btn quiet" style={{ alignSelf: 'center' }} onClick={() => setMax(max + PAGE)}>{Math.min(PAGE, list.length - max)}개 더 보기</button>}
      <details>
        <summary className="small">자료 읽는 법과 출처</summary>
        <div className="stack small muted" style={{ gap: 8, marginTop: 10 }}>
          <p>합격선: 최종 등록자 70% 지점의 국·수·탐 평균 백분위(대학어디가 공개값). 2024~2026학년도, 2026이 가장 많음. 대부분 정수로 반올림된 값, 대학 원문을 확인한 학과는 원문 값.</p>
          <p>판정: 합격선보다 3점 이상 높으면 안정, 넘으면 적정, 3점 안쪽 부족은 소신, 그 밖은 상향.</p>
          <p>2028은 문·이과 통합 수능이라 지난 백분위와 그대로 같지 않음. 계열은 학과 이름으로 나눈 값.</p>
          <p>다른 지역 지역인재·여대·수능 없는 전형 제외. 두세 과목만 보는 대학은 실제 유불리가 다름 → 대학별 산출방식 확인.</p>
          <p>출처: <a className="link-btn small" href="https://neungmun.com/admissions/" target="_blank" rel="noreferrer">능문 입시 자료(대학어디가 공개값)</a></p>
        </div>
      </details>
      {open && <LineSheet h={open} m={m} onClose={() => setOpen(null)} />}
    </section>
  );
}

function YearTable({ l }: { l: JLine }) {
  return (
    <div className="table-wrap"><table className="table tight">
      <thead><tr><th>학년도</th><th className="r">모집</th><th className="r">경쟁률</th><th className="r">충원</th><th className="r">50%</th><th className="r">70%</th><th className="r">영어</th></tr></thead>
      <tbody>{[2, 1, 0].map((i) => { const y = l.years[i]; return (
        <tr key={i}><td className="num">{JY[i]}</td>{!y ? <td colSpan={6} className="muted">자료 없음</td> : <>
          <td className="r num">{y[0] ?? '–'}</td><td className="r num">{f1(y[1])}</td><td className="r num">{y[2] ?? '–'}</td><td className="r num">{f1(y[3])}</td><td className="r num strong">{f1(y[4])}</td><td className="r num">{y[6] ?? y[5] ?? '–'}</td>
        </>}</tr>
      ); })}</tbody>
    </table></div>
  );
}
function LineSheet({ h, m, onClose }: { h: JHit; m: MockScore | undefined; onClose: () => void }) {
  const { l, cut, gap, mine, tier } = h;
  return (
    <Sheet title={`${l.u} ${l.h}`} onClose={onClose}>
      <div className="stack" style={{ gap: 22 }}>
        <div>
          <div className="row" style={{ gap: 12 }}><ULogo u={l.u} size={40} /><p className="small muted">{[l.group && `${l.group}군`, l.track, l.region].filter(Boolean).join(' · ')}</p></div>
          {gap != null && <><p className="display num jt-big" style={{ marginTop: 8 }}>{gapText(gap)}</p><p className="small">{LABEL[tier!]} · 내 점수 {f1(mine)}, {cut!.year}학년도 {cut!.half ? '50% 지점' : '합격선'} {f1(cut!.cut)}</p></>}
          {l.elig === 1 && <p className="small muted">지역인재: 부산·울산·경남 고교 출신</p>}
          {l.elig === 2 && <p className="small muted">별도 지원 자격 필요</p>}
        </div>
        <div><h3>3년 결과</h3><YearTable l={l} /><p className="small muted">50%·70%는 등록자 백분위, 영어는 등급</p></div>
        <PlanCard u={l.u} m={m} h={l.h} />
      </div>
    </Sheet>
  );
}

/* ---------- 2028 산출방식 ---------- */
const TRACK: Record<Track, string> = { sci: '자연', hum: '인문', biz: '상경' };
export function PlanCard({ u, m, h }: { u: string; m: MockScore | undefined; h?: string }) {
  const { state } = useStore();
  const grades = state.grades ?? [];
  const { plan, own, same } = planOf(u);
  const [t, setT] = useState<Track>(h ? trackOf(u, h) : 'sci');
  const hum = humOf(u), hp = humPlan(u, t), c = myTotal(u, m, t);
  const common = hum && !hum.how; // 전 계열 공통
  if (!plan && !own) return (
    <div className="stack" style={{ gap: 8 }}>
      <h3>2028 산출방식</h3>
      <p>2028 시행계획 원문 미확보</p>
      <p className="small muted">2027 반영 비율도 확인된 자료 없음 · 추정값 대신 비워 둠 · 2028 모집요강 발표(수시 2027년 5월, 정시 9월 무렵) 뒤 갱신</p>
    </div>
  );
  const rec = plan?.rec, rs = rec ? recScore(rec, grades) : null;
  const susi = plan ? undefined : own && UNIVS.find((x) => x.id === own.id)?.susi;
  const mixRec = plan ? undefined : own && MIXED.find((x) => x.id === own.id)?.record;
  const eng = hp ? hp.eng : plan ? plan.eng : own!.rule.eng, minus = plan ? plan.engMinus : own!.rule.engMinus;
  const note = hp ? [t === 'biz' && hum!.biz && `${hum!.biz.who} 기준`, hp.note].filter(Boolean).join(' · ') : common ? [hum.note, plan?.note].filter(Boolean).join(' · ') : plan?.note;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h3>{plan?.y27 ? '2027 산출방식' : '2028 산출방식'}</h3>
        {plan?.y27 && <p className="small">2028 원문 미공개 · 2027 정시 모집요강 기준 · 공개 뒤 교체</p>}
        <p className="small muted">{same ? `${same} 본교 시행계획 기준 · ` : ''}{plan ? `${common ? '전 계열 공통' : `${TRACK[t]}계열`} 정시 · ${UNIT[plan.unit]} · ${plan.extra ?? '수능 100%'}` : hp ? `${TRACK[t]}계열 정시` : `${own!.rule.track}${common ? ' · 전 계열 공통' : ''} · ${own!.rule.group}군`}</p>
        {!common && hum && <div style={{ marginTop: 10 }}><Seg value={t} onChange={setT} label="계열별 반영 비율" options={(['sci', 'hum', ...(hum.biz ? ['biz'] : [])] as Track[]).map((v) => ({ value: v, label: TRACK[v] }))} /></div>}
        {h && fieldOf(h) === 'art' && <p className="small">예체능은 실기와 반영 비율이 따로 있음 · 원문 확인</p>}
        {(hp ? howText(hp.how) : plan ? howText(plan.how) : ruleText(own!.rule)).map((t) => <p key={t} style={{ marginTop: 6 }}>{t}</p>)}
      </div>
      {c ? (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>영역</th><th className="r">내 점수</th><th className="r">비중</th><th className="r">반영</th></tr></thead>
          <tbody>
            {c.lines.map((l) => <tr key={l.label}><td>{l.label}</td><td className="r num">{n0(l.pct)}</td><td className="r num">{n0(l.w)}%</td><td className="r num strong">{l.point.toFixed(2)}</td></tr>)}
            <tr><td className="strong">합계</td><td /><td className="r num">100%</td><td className="r num strong">{c.total.toFixed(2)}</td></tr>
          </tbody>
        </table></div>
      ) : <p className="small muted">모의고사 백분위 입력 시 내 점수 계산</p>}
      {c && <p className="small muted">100점 만점 환산{plan?.unit === 'std' ? ' · 표준점수 대학이라 백분위로 어림' : ''} · 가산점 제외</p>}
      {c?.engNote && <p className="small">{c.engNote}</p>}
      {eng && (
        <div>
          <p className="small strong">영어 등급별 {minus ? '감점' : '점수'}</p>
          <div className="table-wrap"><table className="table tight eng-table"><thead><tr>{eng.map((_, i) => <th key={i} className="r">{i + 1}</th>)}</tr></thead><tbody><tr>{eng.map((v, i) => <td key={i} className={`r num${m?.scores.eng?.grade === i + 1 ? ' strong' : ''}`}>{minus && v ? `−${v}` : v}</td>)}</tr></tbody></table></div>
        </div>
      )}
      {note && <p className="small muted">{note}</p>}
      {!plan && !hp && own?.rule.notes.map((n) => <p key={n} className="small muted">{n}</p>)}
      {rec && (
        <div>
          <p className="small strong">교과 등급별 점수(100점 환산)</p>
          <div className="table-wrap"><table className="table tight"><thead><tr><th /><th className="r">1</th><th className="r">2</th><th className="r">3</th><th className="r">4</th><th className="r">5</th></tr></thead><tbody>
            <tr><td>석차등급</td>{rec.t.map((v, i) => <td key={i} className="r num">{v}</td>)}</tr>
            {rec.ach && <tr><td>성취도 A–E</td>{rec.ach.map((v, i) => <td key={i} className="r num">{v}</td>)}</tr>}
          </tbody></table></div>
          <p className="small muted">{rec.sci ? '국·수·영·과' : '국·수·영·사·과'} {rec.pick ? `상위 ${rec.pick}과목` : '전 과목'}{rec.ach ? ` · 석차 ${Math.round((rec.w ?? 0.8) * 100)}% + 성취도 ${Math.round((1 - (rec.w ?? 0.8)) * 100)}%` : ''}{rec.note ? ` · ${rec.note}` : ''}</p>
          {rs != null && <p className="small">내 교과 점수 약 <span className="strong num">{f1(rs)}</span></p>}
        </div>
      )}
      {(susi || mixRec) && <RecTables rule={(susi || mixRec)!} title={susi ? `수시 ${susi.track} · ${susi.mix}` : '정시 학생부 교과 반영'} note={susi ? susi.note : undefined} />}
      {(plan?.min || susi) && <p className="small"><span className="strong">수능 최저</span> {plan ? plan.min : minText(susi!.min)}</p>}
      <p className="small"><a className="link-btn small" href={plan ? planLink(plan) : own!.url} target="_blank" rel="noreferrer">{plan?.y27 ? '2027 모집요강 원문' : '2028 시행계획 원문'}</a> <span className="muted">{(plan ? plan.page : own!.rule.page) ? `정시 ${plan ? plan.page : own!.rule.page}쪽` : ''}{rec ? `, 교과 ${rec.page}쪽` : ''}</span></p>
      <p className="tiny muted">{plan?.y27 ? '2028에는 바뀔 수 있음' : '모집요강 확정 전 계획 · 바뀔 수 있음'}</p>
    </div>
  );
}

function RecTables({ rule, title, note }: { rule: RecordRule; title: string; note?: string }) {
  return (
    <div>
      <p className="small strong">{title}</p>
      {rule.parts.map((p) => (
        <div key={p.label} style={{ marginTop: 6 }}>
          <p className="small">{p.label}{p.weight > 0 && p.weight < 100 ? ` · ${p.weight}%` : ''}</p>
          {(p.table || p.achTable) && <div className="table-wrap"><table className="table tight"><thead><tr><th />{[1, 2, 3, 4, 5].map((g) => <th key={g} className="r">{g}</th>)}</tr></thead><tbody>
            {p.table && <tr><td>등급</td>{p.table.map((v, i) => <td key={i} className="r num">{v}</td>)}</tr>}
            {p.achTable && <tr><td>A–E</td>{p.achTable.map((v, i) => <td key={i} className="r num">{v}</td>)}</tr>}
          </tbody></table></div>}
        </div>
      ))}
      {note && <p className="small muted">{note}</p>}
    </div>
  );
}

/* ---------- 대학별: 정시 결과 · 학교 정보 ---------- */
export function UnivJungsi({ u, data, m }: { u: string; data: JData; m: MockScore | undefined }) {
  const [open, setOpen] = useState<JHit | null>(null);
  const list = useMemo(() => data.lines.filter((l) => l.u === u && l.elig < 2).map((l): JHit => {
    const cut = cutOf(l), mine = mineFor(u, m, trackOf(u, l.h)), gap = cut && mine != null ? mine - cut.cut : null;
    return { l, cut, mine, gap, tier: gap == null ? null : tierOf(gap) };
  }).sort((a, b) => (b.cut?.cut ?? -1) - (a.cut?.cut ?? -1)), [data, u, m]);
  if (!list.length) return <p className="muted">정시 공개 자료 없음</p>;
  return (
    <>
      <div className="card flush table-wrap"><table className="table cmp-table">
        <thead><tr><th>학과</th><th className="r">합격선</th><th className="r">경쟁률</th>{m && <th className="r">판정</th>}</tr></thead>
        <tbody>{list.map((h) => { const y = h.l.years[2]; return (
          <tr key={h.l.key}>
            <td className="lead wrap"><button className="link-btn" style={{ textAlign: 'left' }} onClick={() => setOpen(h)}>{h.l.h}</button><span className="tiny muted" style={{ display: 'block' }}>{[h.l.group && `${h.l.group}군`, h.l.elig === 1 && '지역인재'].filter(Boolean).join(' · ')}</span></td>
            <td className="r num">{h.cut ? f1(h.cut.cut) : '비공개'}{h.cut && h.cut.year !== 2026 && <span className="tiny muted" style={{ display: 'block' }}>{h.cut.year}</span>}</td>
            <td className="r num">{y ? f1(y[1]) : '–'}</td>{m && <td className="r">{h.tier ? LABEL[h.tier] : '–'}</td>}
          </tr>
        ); })}</tbody>
      </table></div>
      <p className="small muted">국·수·탐 평균 백분위 70% 지점 · 경쟁률은 2026학년도</p>
      {open && <LineSheet h={open} m={m} onClose={() => setOpen(null)} />}
    </>
  );
}
export function UnivFacts({ u, data }: { u: string; data: JData }) {
  const x = data.univs.find((a) => a.u === u), b = BALANCE[u], l = LOCAL[u], r = RECRUIT28[u], e = ESSAY28[u], dr = DOCTOR28[u];
  const susi = r && r[0] + r[1] + r[2] + r[3] + r[4], jeong = r && r[5] + r[6] + r[7] + r[8] + r[9];
  if (!x) return <p className="muted">학교 정보 없음</p>;
  return (
    <div className="card">
      <ul className="univ-subj" style={{ margin: 0 }}>
        {INFO.map(([k, unit], i) => <li key={k}><span>{k}</span><span className="num strong">{x.info[i] == null ? '–' : `${num(x.info[i]!)}${unit}`}</span></li>)}
        {r && <>
          <li><span>2028 모집 합계</span><span className="num strong">{num(r[15])}명</span></li>
          <li><span>2028 수시</span><span className="num strong">{num(susi)}명<span className="small muted" style={{ display: 'block', fontWeight: 400 }}>교과 {num(r[0])} · 종합 {num(r[1])}{r[3] ? ` · 실기 ${num(r[3])}` : ''}</span></span></li>
          <li><span>2028 정시</span><span className="num strong">{num(jeong)}명<span className="small muted" style={{ display: 'block', fontWeight: 400 }}>수능 {num(r[5])}{r[8] ? ` · 실기 ${num(r[8])}` : ''}</span></span></li>
        </>}
        {e && <li><span>2028 논술 모집</span><span className="num strong">{num(e[0])}명<span className="small muted"> 작년 {num(e[1])}</span></span></li>}
        {dr && <li><span>2028 지역의사 모집</span><span className="num strong">{dr[2]}명</span></li>}
        {b && <li><span>2028 지역균형 모집</span><span className="num strong">{b[0]}명<span className="small muted"> 작년 {b[1]}</span></span></li>}
        {l && <li><span>2028 지역인재 모집</span><span className="num strong">{num(l[0] + l[1])}명<span className="small muted"> 작년 {num(l[2])}</span></span></li>}
      </ul>
      <p className="small muted" style={{ marginTop: 12 }}>등록금·취업률 등은 2025년 대학 공시 · 모집인원은 대교협 발표(정원 외 포함)</p>
    </div>
  );
}

/* ---------- 2028 일정 · 모집인원 ---------- */
export function Calendar28() {
  const { today } = useStore();
  const { data } = useJungsi();
  const home = new Set(data?.univs.filter((x) => x.region === '부산·울산·경남').map((x) => x.u));
  const next = SCHEDULE28.find((x) => x.to >= today);
  const bal = Object.entries(BALANCE).filter(([u]) => !/여대$/.test(u)).sort((a, b) => b[1][0] - a[1][0]), loc = Object.entries(LOCAL).filter(([u]) => home.has(u)).sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1]);
  return (
    <>
      <section className="section" aria-label="2028 대입 일정">
        <h2>2028 대입 일정</h2>
        <div className="card flush table-wrap"><table className="table cmp-table">
          <thead><tr><th>날짜</th><th>내용</th></tr></thead>
          <tbody>{SCHEDULE28.map((x) => <tr key={x.what}><td className="lead num">{x.when === x.from ? '2027년 8/25(수)' : x.when}</td><td className="wrap"><span className={x === next ? 'strong' : ''}>{x.what}</span>{x.note && <span className="small muted" style={{ display: 'block' }}>{x.note}</span>}</td></tr>)}</tbody>
        </table></div>
        <p className="small muted">출처: <a className="link-btn small" href={KCUE_URL} target="_blank" rel="noreferrer">대교협 2028학년도 시행계획 발표</a> · 대학별 세부 날짜는 모집요강에서 확정</p>
      </section>
      <section className="section" aria-label="2028 모집인원">
        <h2>2028 전국 모집인원</h2>
        <div className="card flush table-wrap"><table className="table cmp-table">
          <thead><tr><th>구분</th><th className="r">2028</th><th className="r">2027</th></tr></thead>
          <tbody>{TOTAL28.map(([k, a, b]) => <tr key={k}><td className="lead">{k}</td><td className="r num strong">{num(a)}</td><td className="r num">{b == null ? '–' : num(b)}</td></tr>)}</tbody>
        </table></div>
        <div className="card flush table-wrap"><table className="table cmp-table">
          <thead><tr><th>전형</th><th className="r">수도권</th><th className="r">비수도권</th></tr></thead>
          <tbody>{TYPE28.map(([k, a, b]) => <tr key={k}><td className="lead">{k}</td><td className="r num">{num(a)}</td><td className="r num">{num(b)}</td></tr>)}</tbody>
        </table></div>
        <details><summary className="small">부울경 지역인재 모집인원 {loc.length}곳</summary>
          <div className="card flush table-wrap" style={{ marginTop: 10 }}><table className="table cmp-table"><thead><tr><th>대학</th><th className="r">수시</th><th className="r">정시</th><th className="r">2027 합계</th></tr></thead><tbody>{loc.map(([u, v]) => <tr key={u}><td className="lead">{u}</td><td className="r num strong">{num(v[0])}</td><td className="r num">{v[1] || '–'}</td><td className="r num">{num(v[2])}</td></tr>)}</tbody></table></div>
        </details>
        <details><summary className="small">수도권 지역균형 모집인원 {bal.length}곳</summary>
          <div className="card flush table-wrap" style={{ marginTop: 10 }}><table className="table cmp-table"><thead><tr><th>대학</th><th className="r">2028</th><th className="r">2027</th></tr></thead><tbody>{bal.map(([u, v]) => <tr key={u}><td className="lead">{u}</td><td className="r num strong">{v[0]}</td><td className="r num">{v[1]}</td></tr>)}</tbody></table></div>
        </details>
      </section>
    </>
  );
}
