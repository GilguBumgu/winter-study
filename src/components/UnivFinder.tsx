// 성적 화면의 '대학 찾기': 조건 검색 · 대학별 입결 · 관심 학과 비교 · 올해 자료
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet } from './ui';
import { RATE27, SRC_JONG, veritas } from '../data/ipsi27';
import { TIERS, YEARS, inGroup, loadIpsi, matches, midOf, myCore, realRate, repCut, search, tierOf, to5, to9, trend,
  type Dept, type Group, type Ipsi, type Line, type Query, type Tier } from '../lib/ipsi';

const f2 = (n: number | null | undefined) => (n == null ? '–' : n.toFixed(2));
const f1 = (n: number | null | undefined) => (n == null ? '–' : n.toFixed(1));
const g5 = (g9: number | null | undefined) => (g9 == null ? '–' : to5(g9).toFixed(2));
const GROUPS: { value: Group; label: string }[] = [
  { value: 'rec', label: '추천' }, { value: '자연', label: '자연' }, { value: '인문', label: '인문' }, { value: '의학', label: '의약학' },
  { value: '예체능', label: '예체능' }, { value: '통합', label: '자유전공' }, { value: 'all', label: '전체' },
];
const GroupSeg = ({ value, onChange }: { value: Group; onChange: (g: Group) => void }) => <Seg value={value} onChange={onChange} label="계열" options={GROUPS} />;
const PAGE = 40;

type View = 'cond' | 'univ' | 'fav' | 'now';

export function UnivFinder() {
  const { state } = useStore();
  const [data, setData] = useState<Ipsi | null>(null);
  const [err, setErr] = useState(false);
  const [view, setView] = useState<View>('cond');
  const [open, setOpen] = useState<Dept | null>(null);
  const load = () => { setErr(false); loadIpsi().then(setData, () => setErr(true)); };
  useEffect(load, []);

  const core = myCore(state.grades ?? []);
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? (core == null ? '' : core.toFixed(2));
  const n = Number(shown);
  const my5 = shown.trim() !== '' && n >= 1 && n <= 5 ? n : null;

  return (
    <>
      <Seg value={view} onChange={setView} label="대학 찾기 종류" options={[{ value: 'cond', label: '조건 검색' }, { value: 'univ', label: '대학별' }, { value: 'fav', label: '관심 학과' }, { value: 'now', label: '올해 자료' }]} />
      {view !== 'now' && (
        <div className="row wrap" style={{ alignItems: 'flex-end', gap: 16 }}>
          <label className="field">비교할 내신 (5등급)
            <input className="input" style={{ width: 120 }} type="number" inputMode="decimal" min={1} max={5} step={0.05} value={shown} placeholder="1.00–5.00" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <p className="small muted" style={{ flex: '1 1 260px', paddingBottom: 4 }}>
            {my5 == null ? '1부터 5 사이로 넣으면 학과마다 판정이 붙어요.' : <>예전 9등급으로는 약 <span className="strong num">{f2(to9(my5))}</span>이에요. {typed == null ? '성적 분석에 넣은 국·영·수·사·과 평균이에요.' : '바꿔 넣은 값은 저장되지 않아요.'}</>}
          </p>
          {typed != null && core != null && <button className="link-btn small" onClick={() => setTyped(null)}>내 성적으로</button>}
        </div>
      )}
      {view === 'now' ? <ThisYear /> : err ? (
        <div className="card row wrap"><p>입결 자료를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p><button className="btn small" onClick={load}>다시 불러오기</button></div>
      ) : !data ? <div className="card" aria-busy="true"><p className="muted">입결 자료를 불러오는 중이에요.</p></div>
        : view === 'cond' ? <Cond data={data} my5={my5} onOpen={setOpen} />
          : view === 'univ' ? <ByUniv data={data} my5={my5} onOpen={setOpen} />
            : <Favs data={data} my5={my5} onOpen={setOpen} />}
      {view !== 'now' && data && <Notes />}
      {open && <DeptSheet d={open} my5={my5} onClose={() => setOpen(null)} />}
    </>
  );
}

const Notes = () => (
  <details>
    <summary className="small">자료 읽는 법과 출처</summary>
    <div className="stack small muted" style={{ gap: 8, marginTop: 10 }}>
      <p>합격선은 최종 등록자 70%컷이에요. 원래 9등급 숫자라서 5등급으로 바꿔 보여 줘요. 교육청·대학 환산표의 평균으로 바꾼 추정값이라 0.1 안팎의 차이는 같다고 보는 편이 맞아요.</p>
      <p>판정은 9등급으로 비교해요. 합격선이 내 내신보다 0.4 넘게 낮은 등급이면 안정, 0.1까지 모자라면 적정, 0.4까지 소신, 0.9까지 상향이에요. 수능 최저, 면접, 서류는 들어 있지 않아요.</p>
      <p>종합전형은 서류 평가가 중심이라 판정을 참고로만 쓰세요. 교과도 대학마다 반영 과목이 달라요. 이를테면 동국대는 성적이 좋은 10과목만 봐요. 대학 방식으로 계산한 내 내신은 성적 분석에 있으니 그 값을 넣어 보면 더 정확해요.</p>
      <p>모집이 3명 이하면 대부분 등급을 공개하지 않아요. 한국외대 교과는 환산점수만 공개해서 등급이 없어요. 여대는 뺐어요.</p>
      <p>출처: 대전가오고 이종필 교사의 2027 수시 상담 노트(대학어디가 발표 자료), 동국대·인천대·가톨릭대·경희대 공식 입시결과.</p>
    </div>
  </details>
);

/* ---------- 조건 검색 ---------- */
function Cond({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const [q, setQ] = useState<Query>({ type: '교과', group: 'rec', region: '', elig: 0, text: '', sort: 'high' });
  const [tiers, setTiers] = useState<Tier[]>(['적정', '소신']);
  const [max, setMax] = useState(PAGE);
  const set = (p: Partial<Query>) => { setQ({ ...q, ...p }); setMax(PAGE); };
  const hits = useMemo(() => search(data, q, my5), [data, q, my5]);
  const count = (t: Tier) => hits.filter((h) => h.tier === t).length;
  const list = my5 == null || !tiers.length ? hits : hits.filter((h) => tiers.includes(h.tier!));
  const toggle = (t: Tier) => { setTiers(tiers.includes(t) ? tiers.filter((x) => x !== t) : [...tiers, t]); setMax(PAGE); };
  return (
    <section className="section" aria-label="조건 검색">
      <div className="row wrap">
        <Seg value={q.type} onChange={(type) => set({ type })} label="전형" options={[{ value: '교과', label: '교과' }, { value: '종합', label: '종합' }]} />
        <GroupSeg value={q.group} onChange={(group) => set({ group })} />
      </div>
      {q.group === 'rec' && <p className="small muted">추천은 생명·바이오 계열 학과만 모은 거예요.</p>}
      <div className="find-form">
        <label className="field wide">대학·학과 이름<input className="input" type="search" value={q.text} placeholder="예: 인하대 생명" onChange={(e) => set({ text: e.target.value })} /></label>
        <label className="field">지역<select className="input" value={q.region} onChange={(e) => set({ region: e.target.value })}><option value="">전국</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">자격<select className="input" value={String(q.elig)} onChange={(e) => set({ elig: e.target.value === 'all' ? 'all' : Number(e.target.value) as 0 | 1 })}><option value="0">누구나 쓰는 전형</option><option value="1">지역인재</option><option value="all">특별전형까지 모두</option></select></label>
        <label className="field">순서<select className="input" value={q.sort} onChange={(e) => set({ sort: e.target.value as Query['sort'] })}><option value="high">합격선 높은 순</option><option value="low">합격선 낮은 순</option><option value="rate">실질 경쟁률 낮은 순</option></select></label>
      </div>
      {my5 != null && (
        <div className="tiers" role="group" aria-label="판정">
          {TIERS.map((t) => <button key={t} aria-pressed={tiers.includes(t)} onClick={() => toggle(t)}><span>{t}</span><span className="num tiny">{count(t)}</span></button>)}
        </div>
      )}
      <p className="small muted" aria-live="polite">{list.length ? `${list.length.toLocaleString()}개` : '조건에 맞는 학과가 없어요. 판정이나 지역을 넓혀 보세요.'}</p>
      {list.length > 0 && (
        <div className="card flush univ-list">
          {list.slice(0, max).map((h) => (
            <button key={h.key} className="univ-row hit" onClick={() => onOpen(h.dept)}>
              <span className="univ-main">
                <span className="strong">{h.dept.u} {h.dept.h}</span>
                <span className="small muted">{h.line.name} · {h.dept.region}</span>
                <span className="small muted num">2026 실질 경쟁률 {f1(h.real)}</span>
              </span>
              <span className="univ-val">
                <span className="strong">{h.tier ?? ''}</span>
                <span className="small num">{h.cut.mid ? '평균' : '합격선'} {g5(h.cut.g9)}</span>
                {h.cut.year !== 2026 && <span className="tiny muted num">{h.cut.year}학년도</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      {list.length > max && <button className="btn quiet" style={{ alignSelf: 'center' }} onClick={() => setMax(max + PAGE)}>{Math.min(PAGE, list.length - max)}개 더 보기</button>}
    </section>
  );
}

/* ---------- 대학별 ---------- */
const best = (d: Dept, t: Line['type']) => {
  const l = d.lines.filter((x) => x.type === t && x.elig === 0 && x.years[2]).map(repCut).filter((c) => c != null);
  return l.length ? Math.max(...l.map((c) => c.g9)) : null;
};
function ByUniv({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const [text, setText] = useState('');
  const [region, setRegion] = useState('');
  const [u, setU] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>('all');
  if (u) {
    const all = data.depts.filter((d) => d.u === u && d.lines.some((l) => l.years[2]));
    const list = all.filter((d) => inGroup(d, group) && matches(d, `${u} ${text}`));
    const now = RATE27.find((r) => r.u === u);
    return (
      <section className="section" aria-label={`${u} 입결`}>
        <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => { setU(null); setText(''); }}><Icon name="chev-l" />대학 목록</button>
        <h2>{u}</h2>
        {now && <p className="small muted">올해(2027학년도) 경쟁률은 {now.gyo && `교과 ${now.gyo[0]}대 1, `}종합 {now.jong[0]}대 1이에요.</p>}
        <GroupSeg value={group} onChange={setGroup} />
        <label className="field">학과 이름<input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} /></label>
        {list.length ? (
          <div className="card flush table-wrap">
            <table className="table cmp-table">
              <thead><tr><th>학과</th><th className="r">교과</th><th className="r">종합</th></tr></thead>
              <tbody>{list.map((d) => (
                <tr key={d.id}>
                  <td className="lead wrap"><button className="link-btn" style={{ textAlign: 'left' }} onClick={() => onOpen(d)}>{d.h}</button></td>
                  {(['교과', '종합'] as const).map((t) => { const c = best(d, t); return <td key={t} className="r num">{g5(c)}{c != null && my5 != null && <span className="small muted" style={{ display: 'block' }}>{tierOf(c - to9(my5))}</span>}</td>; })}
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">맞는 학과가 없어요.</p>}
        <p className="small muted">누구나 쓰는 전형 가운데 합격선이 가장 낮은 값이에요. 학과를 누르면 전형마다 3년 치가 나와요.</p>
      </section>
    );
  }
  const t = text.replace(/\s/g, '').replace(/대학교$/, '대');
  const list = data.univs.filter((x) => (!region || x.region === region) && x.u.includes(t));
  return (
    <section className="section" aria-label="대학별 입결">
      <div className="form-grid" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}>
        <label className="field">대학 이름<input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="field">지역<select className="input" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">전국</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>
      </div>
      {list.length ? (
        <div className="card flush univ-list">
          {list.map((x) => (
            <button key={x.u} className="univ-row" style={{ minHeight: 56 }} onClick={() => { setU(x.u); setText(''); }}>
              <span className="univ-main"><span className="strong">{x.u}</span></span>
              <span className="small muted num">{x.region} · {x.n}개 학과</span>
            </button>
          ))}
        </div>
      ) : <p className="muted">맞는 대학이 없어요.</p>}
    </section>
  );
}

/* ---------- 관심 학과 ---------- */
function Favs({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const { state, update } = useStore();
  const favs = state.favDepts ?? [];
  if (!favs.length) return <div className="card"><p className="muted">아직 담은 학과가 없어요. 조건 검색이나 대학별에서 학과를 연 뒤 별을 누르면 여기서 나란히 비교할 수 있어요.</p></div>;
  type Row = { f: { id: string; u: string; h: string }; d: Dept | undefined; l: Line | null; i: number; n: number };
  const rows = favs.flatMap((f): Row[] => {
    const d = data.byId.get(f.id);
    const lines = d?.lines.filter((l) => l.elig === 0 && l.years[2]) ?? [];
    return d && lines.length ? lines.map((l, i) => ({ f, d, l, i, n: lines.length })) : [{ f, d, l: null, i: 0, n: 1 }];
  });
  return (
    <section className="section" aria-label="관심 학과 비교">
      <div className="card flush table-wrap">
        <table className="table cmp-table">
          <thead><tr><th>학과</th><th>전형</th>{my5 != null && <th>판정</th>}{YEARS.map((y) => <th key={y} className="r">{y}</th>)}<th>3년 변화</th><th className="r">모집</th><th className="r">경쟁률</th><th className="r">충원</th></tr></thead>
          <tbody>
            {rows.map(({ f, d, l, i, n }) => {
              const c = l && repCut(l), y = l?.years[2], t = l && trend(l);
              return (
                <tr key={`${f.id}${i}`}>
                  {i === 0 && <td className="lead" rowSpan={n} style={{ verticalAlign: 'top' }}>{d ? <button className="link-btn" style={{ textAlign: 'left' }} onClick={() => onOpen(d)}><span>{f.u}<br />{f.h}</span></button>
                    : <span>{f.u} {f.h} <button className="link-btn small" onClick={() => update((s) => { s.favDepts = (s.favDepts ?? []).filter((x) => x.id !== f.id); })}>빼기</button></span>}</td>}
                  {!l || !y ? <td colSpan={my5 != null ? 9 : 8} className="muted">2026학년도 모집 자료가 없어요.</td> : <>
                    <td>{l.type}<span className="small muted" style={{ display: 'block' }}>{l.name}</span></td>
                    {my5 != null && <td className="strong">{c ? tierOf(c.g9 - to9(my5)) : '–'}</td>}
                    {l.years.map((v, k) => <td key={k} className="r num">{v ? (v[4] != null ? g5(v[4]) : midOf(v) != null ? <span className="muted">평균 {g5(midOf(v))}</span> : '비공개') : '–'}</td>)}
                    <td>{t == null ? '–' : t <= -0.15 ? '어려워짐' : t >= 0.15 ? '쉬워짐' : '비슷함'}</td>
                    <td className="r num">{y[0] ?? '–'}</td><td className="r num">{f1(y[1])}</td><td className="r num">{y[2] ?? '–'}</td>
                  </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">연도 아래 숫자는 70%컷(5등급 환산)이고, 모집·경쟁률·충원은 2026학년도예요. 누구나 쓰는 전형만 보여요.</p>
    </section>
  );
}

/* ---------- 학과 상세 ---------- */
function DeptSheet({ d, my5, onClose }: { d: Dept; my5: number | null; onClose: () => void }) {
  const { state, update, toast } = useStore();
  const on = (state.favDepts ?? []).some((x) => x.id === d.id);
  const toggle = () => {
    update((s) => { s.favDepts = on ? (s.favDepts ?? []).filter((x) => x.id !== d.id) : [...(s.favDepts ?? []), { id: d.id, u: d.u, h: d.h }]; });
    toast(on ? '관심 학과에서 뺐어요.' : '관심 학과에 담았어요.');
  };
  const now = d.lines.filter((l) => l.years[2]).sort((a, b) => a.elig - b.elig);
  const old = d.lines.filter((l) => !l.years[2]);
  return (
    <Sheet title={`${d.u} ${d.h}`} onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="row wrap">
          <span className="small muted">{d.region} · {d.hy === '통합' ? '자유전공' : d.hy}</span><span className="spacer" />
          <button className={`btn small ${on ? 'active quiet star-on' : 'quiet'}`} aria-pressed={on} onClick={toggle}><Icon name="star" />{on ? '담음' : '관심 학과에 담기'}</button>
        </div>
        {now.length ? now.map((l) => <LineBlock key={l.type + l.name} l={l} my5={my5} />) : <p className="muted">2026학년도에는 모집하지 않았어요.</p>}
        {old.length > 0 && <details><summary className="small">2026학년도에 없어지거나 이름이 바뀐 전형 {old.length}개</summary><div className="stack" style={{ gap: 18, marginTop: 12 }}>{old.map((l) => <LineBlock key={l.type + l.name} l={l} my5={null} />)}</div></details>}
      </div>
    </Sheet>
  );
}

function LineBlock({ l, my5 }: { l: Line; my5: number | null }) {
  const c = repCut(l), gap = c && my5 != null ? c.g9 - to9(my5) : null;
  const mid = l.years.some((y) => y && y[4] == null && midOf(y) != null);
  const flip = l.years.some((y) => y && y[3] != null && y[4] != null && y[3] - y[4] > 0.5);
  return (
    <div className="line-block">
      <div className="row" style={{ alignItems: 'baseline' }}>
        <h3 style={{ fontSize: 17 }}>{l.type} <span style={{ fontWeight: 400 }}>{l.name}</span></h3><span className="spacer" />
        {gap != null && <span className="strong">{tierOf(gap)}</span>}
      </div>
      <Chart l={l} my5={my5} />
      <div className="table-wrap">
        <table className="table ipsi-table">
          <thead><tr><th>학년도</th><th className="r">모집</th><th className="r">경쟁률</th><th className="r">충원</th><th className="r">실질</th><th className="r">50%컷</th><th className="r">70%컷</th></tr></thead>
          <tbody>{l.years.map((y, i) => (
            <tr key={i}>
              <td className="num">{YEARS[i]}</td>
              {!y ? <td colSpan={6} className="muted">모집 없음</td> : <>
                <td className="r num">{y[0] ?? '–'}</td><td className="r num">{f1(y[1])}</td><td className="r num">{y[2] ?? '–'}</td><td className="r num">{f1(realRate(y))}</td>
                {y[4] != null ? <><Grade v={y[3]} /><Grade v={y[4]} strong /></> : midOf(y) != null ? <td colSpan={2} className="r num">평균 {g5(midOf(y))}<span className="tiny muted" style={{ display: 'block' }}>9등급 {f2(midOf(y))}</span></td> : <td colSpan={2} className="r muted">등급 비공개</td>}
              </>}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {l.elig === 1 && <p className="tiny muted">그 지역 고등학교를 다녀야 쓸 수 있는 지역인재 전형이에요.</p>}
      {l.elig === 2 && <p className="tiny muted">지원 자격이 따로 있는 전형이에요.</p>}
      {mid && <p className="tiny muted">70%컷을 공개하지 않은 해는 최종 등록자 평균(일부 대학은 50%컷)이에요.</p>}
      {flip && <p className="tiny muted">50%컷과 70%컷이 뒤집힌 해가 있어요. 대학 환산점수 순서로 자른 값이라 등급만으로 판단하면 어긋날 수 있어요.</p>}
    </div>
  );
}
const Grade = ({ v, strong }: { v: number | null; strong?: boolean }) => (
  <td className={`r num${strong ? ' strong' : ''}`}>{g5(v)}{v != null && <span className="tiny muted" style={{ display: 'block', fontWeight: 400 }}>9등급 {f2(v)}</span>}</td>
);

/** 70%컷 3년 흐름(5등급). 위로 갈수록 좋은 등급. 내 내신은 점선 */
function Chart({ l, my5 }: { l: Line; my5: number | null }) {
  const pts = l.years.flatMap((y, i) => (y && y[4] != null ? [{ i, v: to5(y[4]) }] : []));
  if (pts.length < 2) return null;
  const W = 420, H = 150, L = 34, R = 96, T = 22, B = 26;
  const vs = [...pts.map((p) => p.v), ...(my5 == null ? [] : [my5])];
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 0.4) { const m = (lo + hi) / 2; lo = m - 0.2; hi = m + 0.2; }
  const x = (i: number) => L + ((W - L - R) * i) / 2, y = (v: number) => T + ((H - T - B) * (v - lo)) / (hi - lo);
  const last = pts[pts.length - 1];
  const mine = my5 == null ? null : y(my5);
  const label = Math.abs((mine ?? -99) - y(last.v)) < 16 && mine != null ? y(last.v) + (mine >= y(last.v) ? 18 : -10) : (mine ?? 0) + 4;
  return (
    <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`70%컷 ${pts.map((p) => `${YEARS[p.i]}학년도 ${p.v.toFixed(2)}`).join(', ')}${my5 == null ? '' : `, 내 내신 ${my5.toFixed(2)}`}`}>
      {YEARS.map((yr, i) => <text key={yr} x={x(i)} y={H - 6} textAnchor="middle">{yr}</text>)}
      {mine != null && <><line x1={L - 14} x2={W - R + 14} y1={mine} y2={mine} stroke="var(--ink-56)" strokeWidth={1.5} strokeDasharray="4 4" /><text x={W - R + 20} y={label}>내 내신 {my5!.toFixed(2)}</text></>}
      <polyline fill="none" stroke="var(--blue)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} />
      {pts.map((p) => (
        <g key={p.i}>
          <circle cx={x(p.i)} cy={y(p.v)} r={5} fill="var(--blue)" stroke="var(--canvas)" strokeWidth={2} />
          {p !== last && <text className="val" x={x(p.i)} y={y(p.v) - 11} textAnchor="middle">{p.v.toFixed(2)}</text>}
          <circle cx={x(p.i)} cy={y(p.v)} r={18} fill="transparent"><title>{`${YEARS[p.i]}학년도 70%컷 ${p.v.toFixed(2)}`}</title></circle>
        </g>
      ))}
      <text className="val" x={W - R + 20} y={y(last.v) + 4}>70%컷 {last.v.toFixed(2)}</text>
    </svg>
  );
}

/* ---------- 올해 자료 ---------- */
const gapOf = (r: [number, number | null] | null) => (!r ? <span className="muted">없음</span> : <>{r[0].toFixed(2)}<span className="small muted" style={{ display: 'block' }}>{r[1] == null ? '작년 자료 없음' : `작년 ${r[1].toFixed(2)}`}</span></>);
function ThisYear() {
  return (
    <>
      <section className="section" aria-label="올해 수능">
        <h2>2027학년도 수능</h2>
        <div className="card flush table-wrap">
          <table className="table cmp-table">
            <thead><tr><th>영역</th><th className="r">1등급컷</th><th className="r">최고점</th><th>작년과 비교</th></tr></thead>
            <tbody>
              <tr><td className="lead">국어</td><td className="r num strong">130</td><td className="r num">139</td><td className="wrap">1등급 3점, 최고점 8점 내려감</td></tr>
              <tr><td className="lead">수학</td><td className="r num strong">127</td><td className="r num">139</td><td className="wrap">1등급 1점 내려감, 최고점 같음</td></tr>
              <tr><td className="lead">영어</td><td className="r num strong">90점 이상</td><td className="r num">–</td><td className="wrap">1등급이 9.76%로 약 3배</td></tr>
            </tbody>
          </table>
        </div>
        <p className="small muted">2026년 12월 10일 평가원 채점 결과이고 국어·수학은 표준점수예요. 2028 수능부터는 선택과목이 없어지고 통합사회·통합과학을 보니 등급컷을 그대로 견주지는 마세요. <a className="link-btn small" href="https://news.nate.com/view/20261210n23360" target="_blank" rel="noreferrer">기사 보기</a></p>
      </section>
      <section className="section" aria-label="올해 수시 경쟁률">
        <h2>2027학년도 수시 경쟁률</h2>
        <p className="small muted">교과는 대부분 떨어졌어요. 상위권 대학 교과 평균이 8.62에서 7.05로 내려갔고, 인하대 지역균형도 8.99에서 6.31이 됐어요. 기사에서는 교과전형에 서류평가를 넣는 대학이 늘고 N수생이 많아 상향 지원이 줄어든 점을 까닭으로 꼽아요.</p>
        <div className="card flush table-wrap">
          <table className="table cmp-table">
            <thead><tr><th>대학</th><th className="r">교과</th><th className="r">종합</th></tr></thead>
            <tbody>{RATE27.map((r) => <tr key={r.u}><td className="lead"><a className="link-btn" href={veritas(r.src)} target="_blank" rel="noreferrer">{r.u}</a></td><td className="r num">{gapOf(r.gyo)}</td><td className="r num">{gapOf(r.jong)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="small muted">정원 안에서 뽑는 대표 전형 기준이에요. 대학 이름을 누르면 기사가 열려요. 상위권 종합 수치는 <a className="link-btn small" href={veritas(SRC_JONG)} target="_blank" rel="noreferrer">종합전형 집계 기사</a>에서 가져왔어요. 학과별 2027학년도 합격선은 아직 어느 대학도 발표하지 않았어요. 정시 원서는 2027년 1월 4일부터 7일까지예요.</p>
      </section>
    </>
  );
}
