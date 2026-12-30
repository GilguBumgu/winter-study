// 성적 화면의 '대학 찾기': 조건 검색 · 대학별 입결 · 관심 학과 비교 · 올해 자료
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet } from './ui';
import { CSAT_OPT, Calendar28, JungsiFind, PlanCard, UnivFacts, UnivJungsi, useJungsi } from './UnivInfo';
import { ULogo } from './ULogo';
import { UnivNotes, useInfoIndex } from './UnivNotes';
import { latestMock } from '../lib/admission';
import { csatOnly, has28, ruleName } from '../lib/plan';
import { RATE27, SRC_JONG, veritas } from '../data/ipsi27';
import { TIERS, YEARS, inGroup, loadIpsi, matches, midOf, myCore, realRate, repCut, search, tierOf, to5, to9, trend,
  type Dept, type Group, type Ipsi, type Line, type Query, type Tier } from '../lib/ipsi';

const f2 = (n: number | null | undefined) => (n == null ? '–' : n.toFixed(2));
const f1 = (n: number | null | undefined) => (n == null ? '–' : n.toFixed(1));
const g5 = (g9: number | null | undefined) => (g9 == null ? '–' : to5(g9).toFixed(2));
const GROUPS: { value: Group; label: string }[] = [
  { value: 'rec', label: '추천' }, { value: '제약', label: '제약·신약' }, { value: '약학', label: '약학과' }, { value: '자연', label: '자연' }, { value: '인문', label: '인문' }, { value: '의학', label: '의약학' },
  { value: '예체능', label: '예체능' }, { value: '통합', label: '자유전공' }, { value: 'all', label: '전체' },
];
const GroupSeg = ({ value, onChange }: { value: Group; onChange: (g: Group) => void }) => <Seg value={value} onChange={onChange} label="계열" options={GROUPS} />;
const PAGE = 40;

type View = 'cond' | 'jungsi' | 'univ' | 'fav' | 'now';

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
      <Seg value={view} onChange={setView} label="대학 찾기 종류" options={[{ value: 'cond', label: '수시 검색' }, { value: 'jungsi', label: '정시 검색' }, { value: 'univ', label: '대학별' }, { value: 'fav', label: '관심 학과' }, { value: 'now', label: '일정·자료' }]} />
      {view !== 'now' && view !== 'jungsi' && (
        <div className="row wrap" style={{ alignItems: 'flex-end', gap: 16 }}>
          <label className="field">비교할 내신 (5등급)
            <input className="input" style={{ width: 120 }} type="number" inputMode="decimal" min={1} max={5} step={0.05} value={shown} placeholder="1.00–5.00" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <p className="small muted" style={{ flex: '1 1 260px', paddingBottom: 4 }}>
            {my5 == null ? '1–5 입력 시 판정 표시' : <>9등급제 환산 약 <span className="strong num">{f2(to9(my5))}</span>{typed == null ? ' · 국·영·수·사·과 평균' : ' · 임시 값(저장 안 함)'}</>}
          </p>
          {typed != null && core != null && <button className="link-btn small" onClick={() => setTyped(null)}>내 성적으로</button>}
        </div>
      )}
      {view === 'now' ? <><Calendar28 /><ThisYear /></> : view === 'jungsi' ? <JungsiFind /> : err ? (
        <div className="card row wrap"><p>입결 자료 불러오기 실패 · 인터넷 확인</p><button className="btn small" onClick={load}>다시 불러오기</button></div>
      ) : !data ? <div className="card" aria-busy="true"><p className="muted">입결 자료 불러오는 중</p></div>
        : view === 'cond' ? <Cond data={data} my5={my5} onOpen={setOpen} />
          : view === 'univ' ? <ByUniv data={data} my5={my5} onOpen={setOpen} />
            : <Favs data={data} my5={my5} onOpen={setOpen} />}
      {(view === 'cond' || view === 'fav') && data && <Notes />}
      {open && <DeptSheet d={open} my5={my5} onClose={() => setOpen(null)} />}
    </>
  );
}

const Notes = () => (
  <details>
    <summary className="small">자료 읽는 법과 출처</summary>
    <div className="stack small muted" style={{ gap: 8, marginTop: 10 }}>
      <p>합격선: 최종 등록자 70%컷. 9등급 → 5등급 환산 추정값, 오차 0.1 안팎.</p>
      <p>판정(9등급 기준): 0.4 이상 여유 안정, 0.1 부족까지 적정, 0.4까지 소신, 0.9까지 상향. 수능 최저·면접·서류 미반영.</p>
      <p>종합전형은 서류 중심, 판정은 참고용. 교과도 대학별 반영 과목 다름(예: 동국대 상위 10과목).</p>
      <p>모집 3명 이하는 대부분 등급 비공개. 한국외대 교과는 환산점수만 공개. 여대 제외.</p>
      <p>지역인재는 부산·울산·경남 대학만 표시, 다른 지역 제외. 지역균형은 학교장추천 전형이라 전국 지원 가능.</p>
      <p>출처: 대전가오고 이종필 교사의 2027 수시 상담 노트(대학어디가 발표 자료), 동국대·인천대·가톨릭대·경희대 공식 입시결과.</p>
    </div>
  </details>
);

/* ---------- 조건 검색 ---------- */
function Cond({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const [q, setQ] = useState<Query>({ type: '교과', group: 'rec', region: '', elig: 'mine', text: '', sort: 'high' });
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
      {q.group === 'rec' && <p className="small muted">추천 = 제약·신약 먼저, 이어서 생명·바이오 · 약학과는 따로 · 다른 계열은 옆에서 선택</p>}
      <div className="find-form">
        <label className="field wide">대학·학과 이름<input className="input" type="search" value={q.text} placeholder="예: 인하대 생명" onChange={(e) => set({ text: e.target.value })} /></label>
        <label className="field">지역<select className="input" value={q.region} onChange={(e) => set({ region: e.target.value })}><option value="">전국</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">자격<select className="input" value={String(q.elig)} onChange={(e) => set({ elig: e.target.value === '0' ? 0 : e.target.value === '1' ? 1 : e.target.value as 'mine' | 'all' })}><option value="mine">지원 가능 전체</option><option value="0">전국 전형만</option><option value="1">지역인재만(부울경)</option><option value="all">특별전형 포함</option></select></label>
        <label className="field">순서<select className="input" value={q.sort} onChange={(e) => set({ sort: e.target.value as Query['sort'] })}><option value="high">합격선 높은 순</option><option value="low">합격선 낮은 순</option><option value="rate">실질 경쟁률 낮은 순</option></select></label>
      </div>
      {my5 != null && (
        <div className="tiers" role="group" aria-label="판정">
          {TIERS.map((t) => <button key={t} aria-pressed={tiers.includes(t)} onClick={() => toggle(t)}><span>{t}</span><span className="num tiny">{count(t)}</span></button>)}
        </div>
      )}
      <p className="small muted" aria-live="polite">{list.length ? `${list.length.toLocaleString()}개` : '조건에 맞는 학과 없음'}</p>
      {list.length > 0 && (
        <div className="card flush univ-list">
          {list.slice(0, max).map((h) => (
            <button key={h.key} className="univ-row hit" onClick={() => onOpen(h.dept)}>
              <ULogo u={h.dept.u} />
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
  const l = d.lines.filter((x) => x.type === t && x.elig <= 1 && x.years[2]).map(repCut).filter((c) => c != null);
  return l.length ? Math.max(...l.map((c) => c.g9)) : null;
};
function ByUniv({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const [text, setText] = useState('');
  const [region, setRegion] = useState('');
  const [csat, setCsat] = useState(false);
  const [u, setU] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>('all');
  const [tab, setTab] = useState<'plan' | 'jungsi' | 'susi' | 'info' | 'note'>('plan');
  const notes = useInfoIndex();
  const j = useJungsi();
  const { state } = useStore();
  const mock = latestMock(state.mocks ?? []);
  if (u) {
    const all = data.depts.filter((d) => d.u === u && d.lines.some((l) => l.years[2]));
    const list = all.filter((d) => inGroup(d, group) && matches(d, `${u} ${text}`));
    const now = RATE27.find((r) => r.u === u);
    return (
      <section className="section" aria-label={`${u} 입결`}>
        <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => { setU(null); setText(''); }}><Icon name="chev-l" />대학 목록</button>
        <h2 className="row" style={{ gap: 12 }}><ULogo u={u} size={40} />{u}</h2>
        <Seg value={tab} onChange={setTab} label="대학 자료" options={[{ value: 'plan', label: '산출방식' }, { value: 'note', label: '상세 조사' }, { value: 'jungsi', label: '정시 결과' }, { value: 'susi', label: '수시 결과' }, { value: 'info', label: '학교 정보' }]} />
        {tab === 'note' && <UnivNotes u={u} />}
        {tab === 'plan' && <div className="card"><PlanCard u={u} m={mock} /></div>}
        {(tab === 'jungsi' || tab === 'info') && (j.err ? <div className="card row wrap"><p>자료 불러오기 실패 · 인터넷 확인</p><button className="btn small" onClick={j.load}>다시 불러오기</button></div>
          : !j.data ? <div className="card" aria-busy="true"><p className="muted">자료 불러오는 중</p></div>
            : tab === 'jungsi' ? <UnivJungsi u={u} data={j.data} m={mock} /> : <UnivFacts u={u} data={j.data} />)}
        {tab === 'susi' && <>
        {now && <p className="small muted">올해(2027학년도) 경쟁률: {now.gyo && `교과 ${now.gyo[0]}대 1, `}종합 {now.jong[0]}대 1</p>}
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
        ) : <p className="muted">학과 없음</p>}
        <p className="small muted">지원 가능 전형 중 가장 낮은 합격선</p>
        <Notes />
        </>}
      </section>
    );
  }
  const t = text.replace(/\s/g, '').replace(/대학교$/, '대');
  const all = j.data ? [...j.data.univs.map((x) => ({ ...x, s: data.univs.find((y) => y.u === x.u)?.n ?? 0 })), ...data.univs.filter((y) => !j.data!.univs.some((x) => x.u === y.u)).map((y) => ({ u: y.u, region: y.region, n: 0, s: y.n }))].sort((a, b) => a.u.localeCompare(b.u)) : data.univs.map((x) => ({ u: x.u, region: x.region, n: 0, s: x.n }));
  const list = all.filter((x) => (!region || x.region === region) && (!csat || csatOnly(x.u)) && x.u.includes(t));
  return (
    <section className="section" aria-label="대학별 입결">
      <Seg value={csat ? 'csat' : 'all'} onChange={(v) => setCsat(v === 'csat')} label="정시 반영 방식" options={CSAT_OPT} />
      <div className="form-grid" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}>
        <label className="field">대학 이름<input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="field">지역<select className="input" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">전국</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>
      </div>
      <p className="small muted">{csat ? `${list.length}곳 · 2028 정시가 수능 100% 또는 수능 + 출결만 · 원문 미확보 대학은 빠짐` : `${list.length}곳 중 2028 산출방식 확인 ${list.filter((x) => has28(x.u)).length}곳 · 상세 조사 ${list.filter((x) => notes[x.u]).length}곳`}</p>
      {list.length ? (
        <div className="card flush univ-list">
          {list.map((x) => (
            <button key={x.u} className="univ-row" style={{ minHeight: 56 }} onClick={() => { setU(x.u); setText(''); }}>
              <ULogo u={x.u} />
              <span className="univ-main"><span className="strong">{x.u}</span><span className="small muted num">{x.region} · 수시 {x.s}개 · 정시 {x.n}개</span></span>
              <span className="small muted">{ruleName(x.u)}</span>
            </button>
          ))}
        </div>
      ) : <p className="muted">대학 없음</p>}
    </section>
  );
}

/* ---------- 관심 학과 ---------- */
function Favs({ data, my5, onOpen }: { data: Ipsi; my5: number | null; onOpen: (d: Dept) => void }) {
  const { state, update } = useStore();
  const favs = state.favDepts ?? [];
  if (!favs.length) return <div className="card"><p className="muted">담은 학과 없음 · 학과 화면에서 별 누르기</p></div>;
  type Row = { f: { id: string; u: string; h: string }; d: Dept | undefined; l: Line | null; i: number; n: number };
  const rows = favs.flatMap((f): Row[] => {
    const d = data.byId.get(f.id);
    const lines = d?.lines.filter((l) => l.elig <= 1 && l.years[2]) ?? [];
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
                  {i === 0 && <td className="lead" rowSpan={n} style={{ verticalAlign: 'top' }}>{d ? <button className="link-btn" style={{ textAlign: 'left' }} onClick={() => onOpen(d)}><span className="row" style={{ gap: 8 }}><ULogo u={f.u} size={26} /><span>{f.u}<br />{f.h}</span></span></button>
                    : <span>{f.u} {f.h} <button className="link-btn small" onClick={() => update((s) => { s.favDepts = (s.favDepts ?? []).filter((x) => x.id !== f.id); })}>빼기</button></span>}</td>}
                  {!l || !y ? <td colSpan={my5 != null ? 9 : 8} className="muted">2026학년도 자료 없음</td> : <>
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
      <p className="small muted">연도별 70%컷(5등급 환산) · 모집·경쟁률·충원은 2026학년도 · 지원 가능 전형만</p>
    </section>
  );
}

/* ---------- 학과 상세 ---------- */
function DeptSheet({ d, my5, onClose }: { d: Dept; my5: number | null; onClose: () => void }) {
  const { state, update, toast } = useStore();
  const on = (state.favDepts ?? []).some((x) => x.id === d.id);
  const toggle = () => {
    update((s) => { s.favDepts = on ? (s.favDepts ?? []).filter((x) => x.id !== d.id) : [...(s.favDepts ?? []), { id: d.id, u: d.u, h: d.h }]; });
    toast(on ? '관심 학과에서 제외됨' : '관심 학과에 추가됨');
  };
  const now = d.lines.filter((l) => l.years[2]).sort((a, b) => a.elig - b.elig);
  const old = d.lines.filter((l) => !l.years[2]);
  return (
    <Sheet title={`${d.u} ${d.h}`} onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="row wrap">
          <ULogo u={d.u} size={40} /><span className="small muted">{d.region} · {d.hy === '통합' ? '자유전공' : d.hy}</span><span className="spacer" />
          <button className={`btn small ${on ? 'active quiet star-on' : 'quiet'}`} aria-pressed={on} onClick={toggle}><Icon name="star" />{on ? '담음' : '관심 학과에 담기'}</button>
        </div>
        {now.length ? now.map((l) => <LineBlock key={l.type + l.name} l={l} my5={my5} />) : <p className="muted">2026학년도 모집 없음</p>}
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
      {l.elig === 1 && <p className="tiny muted">지역인재: 부산·울산·경남 고교 출신</p>}
      {l.elig === 2 && <p className="tiny muted">별도 지원 자격 필요</p>}
      {mid && <p className="tiny muted">70%컷 비공개 연도는 최종 등록자 평균(일부 50%컷)</p>}
      {flip && <p className="tiny muted">50%컷·70%컷 역전 연도 있음(대학 환산점수 기준)</p>}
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
        <p className="small muted">2026-12-10 평가원 채점 결과 · 국어·수학은 표준점수 · 2028 수능과 직접 비교 불가. <a className="link-btn small" href="https://news.nate.com/view/20261210n23360" target="_blank" rel="noreferrer">기사 보기</a></p>
      </section>
      <section className="section" aria-label="올해 수시 경쟁률">
        <h2>2027학년도 수시 경쟁률</h2>
        <p className="small muted">교과 대부분 하락 · 상위권 교과 평균 8.62 → 7.05 · 인하대 지역균형 8.99 → 6.31</p>
        <div className="card flush table-wrap">
          <table className="table cmp-table">
            <thead><tr><th>대학</th><th className="r">교과</th><th className="r">종합</th></tr></thead>
            <tbody>{RATE27.map((r) => <tr key={r.u}><td className="lead"><a className="link-btn" href={veritas(r.src)} target="_blank" rel="noreferrer">{r.u}</a></td><td className="r num">{gapOf(r.gyo)}</td><td className="r num">{gapOf(r.jong)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="small muted">정원 내 대표 전형 기준. 상위권 종합 출처: <a className="link-btn small" href={veritas(SRC_JONG)} target="_blank" rel="noreferrer">종합전형 집계 기사</a>. 2027학년도 학과별 합격선 미발표. 정시 원서 2027-01-04~07.</p>
      </section>
    </>
  );
}
