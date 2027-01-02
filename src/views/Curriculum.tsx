import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { Bar, Icon, Seg, Sheet, fmtUnits, pct, shortName, unitName } from '../components/ui';
import { MonthCal, fmtMonth, monthOf, shiftMonth, type DayMark } from '../components/MonthCal';
import { PERIOD } from '../data/seed';
import { courseStat } from '../lib/stats';
import { baselineCounter, doneSet, expectedFinish, isPlannable } from '../lib/planner';
import { fmtMD, type ISODate } from '../lib/date';
import { toggleLecture } from '../lib/actions';
import { setDoneCount } from '../lib/progressUpdate';
import { SUBJECTS, type Course, type SubjectId } from '../types';

const SUBJ_KEY = 'winter-study:subject';
const PLATFORM = { mega: '메가스터디', mimac: '대성마이맥', none: '' } as const;

export default function Curriculum({ go }: { go: (r: string) => void }) {
  const [tab, setTab] = useState<'list' | 'bulk'>('list');
  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>커리큘럼</h1>
          
        </div>
        <Seg label="보기" value={tab} onChange={setTab} options={[{ value: 'list', label: '강좌 목록' }, { value: 'bulk', label: '진도 일괄 입력' }]} />
      </div>
      {tab === 'list' ? <CourseTree go={go} /> : <BulkInput />}
    </div>
  );
}

function CourseTree({ go }: { go: (r: string) => void }) {
  const { state } = useStore();
  const [showHidden, setShowHidden] = useState(false);
  const [subj, setSubj] = useState<SubjectId>(() => {
    try { const v = localStorage.getItem(SUBJ_KEY); if (SUBJECTS.some((s) => s.id === v)) return v as SubjectId; } catch { /* 무시 */ }
    return SUBJECTS[0].id;
  });
  const pick = (v: SubjectId) => { setSubj(v); setShowHidden(false); try { localStorage.setItem(SUBJ_KEY, v); } catch { /* 무시 */ } };
  const hidden = state.courses.filter((c) => c.hidden && c.subject === subj);
  return (
    <>
      <Seg label="과목" value={subj} onChange={pick} options={SUBJECTS.map((s) => ({ value: s.id, label: s.name }))} />
      {SUBJECTS.filter((s) => s.id === subj).map((s) => {
        const courses = state.courses.filter((c) => c.subject === s.id && !c.hidden);
        if (s.id === 'eng') {
          return (
            <section className="section" key={s.id}>
              <h2>영어 <span className="muted small" style={{ fontFamily: 'var(--font-body)', fontWeight: 400 }}>학원 1:1 코칭</span></h2>
              <div className="card stack small">
                <p><span className="strong">코칭</span> 화·목 22:00–23:40, 일 11:50–13:30</p>
                <p><span className="strong">단어</span> 매일 맨 처음 30분~1시간, 매일 시험 (점수는 오늘·공부시간 화면에서 입력)</p>
                <p><span className="strong">숙제</span> 약 1.5시간, 코칭 전날(월·수·토)에만</p>
              </div>
            </section>
          );
        }
        const teachers = [...new Set(courses.map((c) => c.teacher))];
        return (
          <section className="section" key={s.id}>
            <h2>{s.name}</h2>
            <div className="stack" style={{ gap: 16 }}>
              {teachers.map((t) => (
                <div key={t} className="card flush">
                  <div style={{ padding: '16px 20px 4px' }}><h3>{t}</h3></div>
                  <div className="list">
                    {courses.filter((c) => c.teacher === t).map((c) => <CourseRow key={c.id} c={c} go={go} />)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {hidden.length > 0 && (
        <section className="section">
          <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setShowHidden((v) => !v)}>
            {showHidden ? '숨긴 강좌 접기' : `숨긴 강좌 ${hidden.length}개 (계획에 없음)`}
          </button>
          {showHidden && (
            <div className="card flush list">
              {hidden.map((c) => <CourseRow key={c.id} c={c} go={go} />)}
            </div>
          )}
        </section>
      )}
    </>
  );
}

function finishText(f: ReturnType<typeof courseStat>['finish']): string | null {
  if (f === 'done') return '완강';
  if (f === 'overflow') return '3/24 안에 못 끝남';
  if (!f) return null;
  return `예상 완강 ${fmtMD(f)}`;
}

function CourseRow({ c }: { c: Course; go: (r: string) => void }) {
  const { state, update, today, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [cal, setCal] = useState(false);
  const [unitMode, setUnitMode] = useState(false);
  const [probMode, setProbMode] = useState(false);
  const [totalDraft, setTotalDraft] = useState<string>(c.totalLectures ? String(c.totalLectures) : '');
  const counter = useMemo(() => baselineCounter(state.baseline, state.baselineInitial), [state.baseline]);
  const st = courseStat(state, c, today, counter);
  const prog = state.progress[c.id];
  const plannedToday = new Set(state.plan.days[today]?.[c.id] ?? []);
  const meta = [c.stage, PLATFORM[c.platform], c.avgMinutes ? `평균 ${c.avgMinutes}분` : null].filter(Boolean).join(' · ');

  const applyTotal = (release: boolean) => {
    const n = Number(totalDraft);
    if (!Number.isFinite(n) || n <= 0) { toast('강 수는 숫자로 입력'); return; }
    update((d) => { const x = d.courses.find((y) => y.id === c.id)!; x.totalLectures = Math.round(n); if (release) x.released = true; });
    toast(c.track ? '반영됨 · 계획표에서 자동 재배치 필요' : '반영됨');
  };

  let status: string | null = null;
  if (c.upcoming) status = `예정 · ${c.upcoming}`;
  else if (c.skip) status = '안 듣기로 결정';
  else if (c.hidden) status = '계획에 없음';
  else if (!c.released) status = '출시 대기';

  const dim = !!status && !c.hidden;
  return (
    <div style={{ padding: '14px 20px' }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="strong" style={{ color: dim ? 'var(--ink-56)' : undefined }}>{c.name}</p>
          <p className="small muted">{meta}{status ? ` · ${status}` : ''}</p>
        </div>
        {st.total != null && !c.upcoming && !c.noLectures && (
          <div style={{ textAlign: 'right' }}>
            <p className="strong num">{st.done}<span className="muted" style={{ fontWeight: 400 }}>/{st.total}{c.unit ?? '강'}</span></p>
            <p className="small muted num">{pct(st.pct)}</p>
          </div>
        )}
        {st.total != null && !c.noLectures && !c.upcoming && (
          <button className="icon-btn" aria-expanded={open} aria-label={`${c.name} 강 목록 ${open ? '접기' : '펼치기'}`} onClick={() => setOpen((v) => !v)}
            style={{ transform: open ? 'rotate(180deg)' : undefined }}>
            <Icon name="chev-d" />
          </button>
        )}
      </div>

      {st.total != null && !c.noLectures && !c.upcoming && (
        <div style={{ marginTop: 10 }}>
          <Bar value={st.pct ?? 0} label={`${c.name} 진도`} />
          <p className="small muted" style={{ marginTop: 6 }}>
            {[
              !c.skip && isPlannable(c) ? finishText(st.finish) : null,
              st.diff != null && st.diff !== 0 ? `계획보다 ${Math.abs(st.diff)}강 ${st.diff > 0 ? '앞섬' : '뒤처짐'}` : null,
              prog?.sitePercent != null ? `사이트 ${prog.sitePercent}%${prog.siteCheckedAt ? ` (${fmtMD(prog.siteCheckedAt.slice(0, 10) as ISODate)} 확인)` : ''}` : null,
              c.endDate ? `수강 종료 ${c.endDate.slice(0, 4) === '2026' ? fmtMD(c.endDate) : c.endDate}` : null,
              c.openDate && c.openDate > today ? `${fmtMD(c.openDate)} 개강` : null,
              plannedToday.size ? `오늘 ${fmtUnits(c, [...plannedToday])}` : null,
            ].filter(Boolean).join(' · ')}
          </p>
          {isPlannable(c) && !c.skip && (
            <button className="link-btn small" style={{ marginTop: 4 }} onClick={() => setCal(true)}>
              <Icon name="plan" /> 완강 목표일
            </button>
          )}
        </div>
      )}
      {cal && <DeadlineSheet c={c} onClose={() => setCal(false)} />}

      {c.note && <p className="small muted" style={{ marginTop: 6 }}>{c.note}</p>}

      {(c.totalLectures == null || !c.released) && !c.upcoming && !c.noLectures && !c.hidden && (
        <div className="row wrap" style={{ marginTop: 10, gap: 8 }}>
          <label className="sr-only" htmlFor={`total-${c.id}`}>{c.name} 총 강 수</label>
          <input id={`total-${c.id}`} className="input narrow num" type="number" inputMode="numeric" placeholder="강 수" value={totalDraft} onChange={(e) => setTotalDraft(e.target.value)} />
          {!c.released
            ? <button className="btn small quiet" onClick={() => applyTotal(true)}>출시 반영</button>
            : <button className="btn small quiet" onClick={() => applyTotal(false)}>강 수 저장</button>}
        </div>
      )}

      {open && st.total != null && (
        <div className="fade-in" style={{ marginTop: 14 }}>
          <div className="lec-grid" role="group" aria-label={`${c.name} 강 번호`}>
            {Array.from({ length: st.total }, (_, i) => i + 1).map((n) => {
              const on = !!prog?.done[n];
              const ue = !!c.unitEnds?.includes(n);
              const sk = !!prog?.skip?.[n];
              const pb = !!prog?.prob?.[n];
              return (
                <button key={n} aria-pressed={unitMode ? ue : probMode ? pb : on} className={[plannedToday.has(n) && !unitMode && 'planned-today', ue && 'unit-end', sk && 'skip', pb && 'prob'].filter(Boolean).join(' ') || undefined}
                  aria-label={unitMode ? `${n}강에서 소단원 끝${ue ? ' (지정됨)' : ''}` : probMode ? `${n}강 문풀 강${pb ? ' (지정됨)' : ''}` : `${shortName(c)} ${unitName(c, n)}${pb ? ' 문풀' : ''}${on ? ' 완료' : sk ? ' 안 들음' : ''}${ue ? ' · 소단원 끝' : ''}`}
                  title={c.labels?.[n - 1]}
                  onClick={() => unitMode
                    ? update((d) => { const x = d.courses.find((y) => y.id === c.id)!; const set = new Set(x.unitEnds ?? []); if (set.has(n)) set.delete(n); else set.add(n); x.unitEnds = [...set].sort((a, b) => a - b); })
                    : probMode
                      ? update((d) => { const p = (d.progress[c.id] ??= { done: {} }); p.prob ??= {}; if (p.prob[n]) delete p.prob[n]; else p.prob[n] = true; if (p.skip) delete p.skip[n]; })
                      : update((d) => toggleLecture(d, c.id, n, today))}>
                  {n}
                </button>
              );
            })}
          </div>
          <div className="row wrap" style={{ marginTop: 10, gap: 8 }}>
            <AvailableEditor c={c} />
            {c.selective && (
              <button className="btn small quiet" aria-pressed={probMode} onClick={() => { setProbMode((v) => !v); setUnitMode(false); }}>
                {probMode ? '문풀 강 표시 끝' : '문풀 강 표시'}
              </button>
            )}
            {c.track === 'sci' && (
              <button className="btn small quiet" aria-pressed={unitMode} onClick={() => setUnitMode((v) => !v)}>
                {unitMode ? '소단원 나누기 끝' : '소단원 나누기'}
              </button>
            )}
          </div>
          {c.track === 'sci' && (
            <p className="tiny muted" style={{ marginTop: 6 }}>
              {unitMode
                ? '소단원의 마지막 강([문제편] 바로 앞) 선택 · 완료 후 계획표 → 자동 재배치'
                : c.unitEnds?.length
                  ? `소단원 ${c.unitEnds.length}개 지정됨 · 과학 시간마다 소단원 하나씩 배치(오른쪽 굵은 선 = 소단원 끝)`
                  : c.probLectures?.length ? '한 번에 소단원 하나 · 개념 강 → [문제편]' : '소단원 미지정 · 하루 2강 기준'}
            </p>
          )}
          {c.track === 'sci' && unitMode && <UnitPaste c={c} onDone={() => setUnitMode(false)} />}
          {c.selective && (
            <p className="tiny muted" style={{ marginTop: 6 }}>
              {probMode
                ? '문풀 강 선택(점으로 표시 · 완강 계산 포함)'
                : `${c.selective}${Object.keys(prog?.prob ?? {}).length ? ` · 문풀 강 ${Object.keys(prog!.prob!).length}개 표시됨` : ''}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** 현장ver.처럼 강의가 순차 공개될 때 '공개된 강 수' */
function AvailableEditor({ c }: { c: Course }) {
  const { update } = useStore();
  if (!c.track || c.subject !== 'math' || !c.id.startsWith('idea')) return null;
  return (
    <label className="row small muted" style={{ gap: 8 }}>
      공개된 강 수
      <input className="input narrow num" type="number" inputMode="numeric" placeholder="전체" value={c.availableLectures ?? ''}
        onChange={(e) => update((d) => { const x = d.courses.find((y) => y.id === c.id)!; x.availableLectures = e.target.value === '' ? null : Number(e.target.value); })} />
      <span className="tiny">비워두면 전부 공개로 계산</span>
    </label>
  );
}

function BulkInput() {
  const { state, update, today, toast } = useStore();
  const rows = state.courses.filter((c) => !c.hidden && !c.upcoming && !c.noLectures && c.totalLectures);
  const [draft, setDraft] = useState<Record<string, { done: string; site: string }>>(() =>
    Object.fromEntries(rows.map((c) => [c.id, {
      done: String(doneSet(state, c.id).size),
      site: state.progress[c.id]?.sitePercent == null ? '' : String(state.progress[c.id].sitePercent),
    }])),
  );
  const [kept, setKept] = useState<Set<string>>(new Set());
  const set = (id: string, k: 'done' | 'site', v: string) => setDraft((p) => ({ ...p, [id]: { ...p[id], [k]: v } }));

  const save = () => {
    update((d) => {
      for (const c of rows) {
        const r = draft[c.id];
        if (!r) continue;
        const n = Math.max(0, Math.min(c.totalLectures!, Number(r.done) || 0));
        if (n !== doneSet(d, c.id).size) setDoneCount(d, c.id, n, today);
        const site = r.site === '' ? null : Number(r.site);
        const p = (d.progress[c.id] ??= { done: {} });
        if (site !== (p.sitePercent ?? null)) { p.sitePercent = site; p.siteCheckedAt = new Date().toISOString(); p.siteSource = 'manual'; }
      }
    });
    toast('진도 저장됨');
  };

  return (
    <section className="section">
      <p className="small muted">
        메가 진도율은 끝까지 본 강의만 집계 · 앱과 다르면 맞는 쪽 선택
      </p>
      <div className="card flush table-wrap">
        <table className="table">
          <thead>
            <tr><th>강좌</th><th className="r">완료 강</th><th className="r">사이트 %</th><th>차이</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const r = draft[c.id];
              const site = r.site === '' ? null : Number(r.site);
              const siteLect = site == null ? null : Math.round((site / 100) * c.totalLectures!);
              const appN = Number(r.done) || 0;
              const mismatch = siteLect != null && Math.abs(siteLect - appN) >= 2 && !kept.has(c.id);
              return (
                <tr key={c.id}>
                  <td>
                    <p className="strong small">{shortName(c)}</p>
                    <p className="tiny muted">{c.teacher} · 총 {c.totalLectures}강</p>
                  </td>
                  <td className="r">
                    <input aria-label={`${c.name} 완료 강`} className="input narrow num" type="number" inputMode="numeric" min={0} max={c.totalLectures!} value={r.done} onChange={(e) => set(c.id, 'done', e.target.value)} />
                  </td>
                  <td className="r">
                    <input aria-label={`${c.name} 사이트 진도율`} className="input narrow num" type="number" inputMode="numeric" min={0} max={100} placeholder="–" value={r.site} onChange={(e) => set(c.id, 'site', e.target.value)} />
                  </td>
                  <td className="small">
                    {mismatch ? (
                      <div className="stack" style={{ gap: 2 }}>
                        <span>앱 {appN}강 · 사이트 기준 약 {siteLect}강</span>
                        <span className="row" style={{ gap: 12 }}>
                          <button className="link-btn small" style={{ minHeight: 36, padding: 0 }} onClick={() => set(c.id, 'done', String(siteLect))}>사이트 값 쓰기</button>
                          <button className="link-btn small" style={{ minHeight: 36, padding: 0, color: 'var(--ink-56)' }} onClick={() => setKept((k) => new Set(k).add(c.id))}>앱 값 유지</button>
                        </span>
                      </div>
                    ) : <span className="muted">–</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row"><span className="spacer" /><button className="btn" onClick={save}>저장</button></div>
    </section>
  );
}

/** 사이트 강의 목록을 붙여 넣으면 [문제편] 바로 앞 강을 소단원 끝으로 */
export function parseUnitEnds(text: string): number[] {
  const ends = new Set<number>();
  let prev: number | null = null;
  for (const line of text.split(/\n/)) {
    const m = line.match(/(\d{1,3})\s*강/) ?? line.match(/^\s*(\d{1,3})[.)\s]/);
    if (!m) continue;
    const n = Number(m[1]);
    if (/문제편/.test(line) && prev != null && prev < n) ends.add(prev);
    prev = n;
  }
  return [...ends].sort((a, b) => a - b);
}

function UnitPaste({ c, onDone }: { c: Course; onDone: () => void }) {
  const { update, toast } = useStore();
  const [text, setText] = useState('');
  const found = text ? parseUnitEnds(text) : [];
  return (
    <div className="stack" style={{ gap: 8, marginTop: 12 }}>
      <label className="field">또는 사이트 강의 목록을 통째로 붙여 넣기
        <textarea className="input" style={{ minHeight: 100 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'24강 [개념편] ...\n25강 [개념편] ...\n26강 [문제편] ...'} />
      </label>
      {text && <p className="small">{found.length ? `소단원 끝 ${found.length}개 찾음: ${found.join(', ')}강` : '[문제편] 강 없음'}</p>}
      <div className="row"><button className="btn small" disabled={!found.length} onClick={() => {
        update((d) => { const x = d.courses.find((y) => y.id === c.id)!; x.unitEnds = found; });
        toast('소단원 저장됨 · 계획표에서 자동 재배치 필요'); onDone();
      }}>이대로 나누기</button></div>
    </div>
  );
}

/** 이 강좌를 언제까지 끝내야 하는지: 월간 달력에 형광펜 */
function DeadlineSheet({ c, onClose }: { c: Course; onClose: () => void }) {
  const { state, today } = useStore();
  const done = doneSet(state, c.id);
  const baseDays = Object.keys(state.baseline).filter((d) => state.baseline[d][c.id]).sort();
  const target = c.mode === 'spread' ? state.settings.spreadTarget : (baseDays[baseDays.length - 1] ?? c.endDate ?? PERIOD.planEnd);
  const finish = expectedFinish(state, c.id);
  const [month, setMonth] = useState(monthOf(target)); // 열자마자 형광펜 날짜가 보이게
  const marks: Record<string, DayMark> = {};
  for (const [d, v] of Object.entries(state.plan.days)) {
    const ns = v[c.id];
    if (!ns) continue;
    const all = ns.every((n) => done.has(n));
    marks[d] = { items: [{ text: fmtUnits(c, ns), tone: all ? 'done' : d < today ? 'late' : 'plan' }] };
  }
  (marks[target] ??= {}).hl = true;
  marks[target].note = '목표';
  if (typeof finish === 'string' && finish.length === 10) { (marks[finish] ??= {}).ring = true; if (finish !== target) marks[finish].note = '예상 완강'; }
  if (c.endDate) { (marks[c.endDate] ??= {}); marks[c.endDate].note = marks[c.endDate].note ? `${marks[c.endDate].note} · 수강 종료` : '수강 종료'; }
  const late = typeof finish === 'string' && finish.length === 10 && finish > target;
  return (
    <Sheet title={shortName(c)} onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <p>
          <span className="strong">{fmtMD(target)}까지</span> 목표{' · '}
          {finish === 'done' ? '완강' : finish === 'overflow' ? '3/24 전 완강 불가' : typeof finish === 'string' && finish.length === 10 ? `예상 완강 ${fmtMD(finish)}${late ? ` · ${Math.round((new Date(finish).getTime() - new Date(target).getTime()) / 86400000)}일 늦음` : ''}` : ''}
        </p>
        <div className="row">
          <button className="icon-btn" aria-label="이전 달" onClick={() => setMonth((m) => shiftMonth(m, -1))}><Icon name="chev-l" /></button>
          <h3 style={{ flex: 1, textAlign: 'center' }}>{fmtMonth(month)}</h3>
          <button className="icon-btn" aria-label="다음 달" onClick={() => setMonth((m) => shiftMonth(m, 1))}><Icon name="chev-r" /></button>
        </div>
        <MonthCal month={month} marks={marks} today={today} maxItems={1} label={`${shortName(c)} ${fmtMonth(month)} 계획`} />
        <div className="cal-legend">
          <span><i style={{ background: '#fff35c' }} />목표 완강일</span>
          <span><i style={{ boxShadow: 'inset 0 0 0 2px var(--blue)', borderColor: 'transparent' }} />예상 완강일</span>
          <span>숫자 = 그날 들을 강</span>
        </div>
      </div>
    </Sheet>
  );
}
