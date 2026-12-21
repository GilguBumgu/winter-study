import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet, fmtLectures, shortName } from '../components/ui';
import { PERIOD, WEEKS } from '../data/seed';
import { addDays, eachDay, fmtMD, fmtMDW, minToHM, type ISODate } from '../lib/date';
import { DAY_TYPE_LABEL, dayType } from '../lib/schedule';
import { baselineCounter, doneSet, expectedFinish, isCritical, isPlannable, overdueItems, rebuildPlan } from '../lib/planner';
import { buildDay, groupByCourse } from '../lib/day';
import type { AppState, Course } from '../types';

export default function Planner({ params, go }: { params: URLSearchParams; go: (r: string) => void }) {
  const { today } = useStore();
  const [view, setView] = useState<'week' | 'day'>(params.get('view') === 'day' ? 'day' : 'week');
  const initialWeek = WEEKS.find((w) => today >= w.from && today <= w.to)?.id ?? 'W0';
  const [week, setWeek] = useState(initialWeek);
  const [day, setDay] = useState<ISODate>(today < PERIOD.start ? PERIOD.start : today);
  const [resched, setResched] = useState(params.get('resched') === '1');

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>계획표</h1>
          <p>못 한 강의는 자동 재배치로 뒤로 밀고, 우선순위가 낮은 것부터 3월로 넘깁니다.</p>
        </div>
        <div className="row wrap">
          <Seg label="보기" value={view} onChange={setView} options={[{ value: 'week', label: '주간' }, { value: 'day', label: '일간' }]} />
          <button className="btn" onClick={() => setResched(true)}>자동 재배치</button>
        </div>
      </div>
      {view === 'week'
        ? <WeekView week={week} setWeek={setWeek} openDay={(d) => { setDay(d); setView('day'); }} />
        : <DayView day={day} setDay={setDay} />}
      {resched && <ReschedSheet onClose={() => { setResched(false); if (params.get('resched')) go('plan'); }} />}
    </div>
  );
}

function WeekView({ week, setWeek, openDay }: { week: string; setWeek: (w: string) => void; openDay: (d: ISODate) => void }) {
  const { state, today } = useStore();
  const w = WEEKS.find((x) => x.id === week)!;
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const counter = useMemo(() => baselineCounter(state.baseline, state.baselineInitial), [state.baseline]);
  const end = w.to;
  const courses = state.courses.filter((c) => isPlannable(c) && !c.optional);

  const rows = courses.map((c) => {
    const done = doneSet(state, c.id);
    let planned = done.size;
    let thisWeek: number[] = [];
    for (const [d, v] of Object.entries(state.plan.days)) {
      const ns = v[c.id];
      if (!ns) continue;
      if (d <= end) planned += ns.filter((n) => !done.has(n)).length;
      if (d >= w.from && d <= w.to) thisWeek = thisWeek.concat(ns);
    }
    const base = counter(c.id, end);
    return { c, base: base == null ? null : Math.min(base, c.totalLectures!), planned: Math.min(planned, c.totalLectures!), done: done.size, thisWeek };
  }).filter((r) => r.thisWeek.length || (r.base != null && r.base > (r.c.totalLectures! > 0 ? 0 : 0) && r.done < r.c.totalLectures!));

  return (
    <>
      <Seg label="주 선택" value={week} onChange={setWeek} options={WEEKS.map((x) => ({ value: x.id, label: x.label }))} />
      <section className="section">
        <div className="section-head">
          <h2>{w.label} <span className="muted small" style={{ fontFamily: 'var(--font-body)', fontWeight: 400 }}>{fmtMD(w.from)}–{fmtMD(w.to)}{w.note ? ` · ${w.note}` : ''}</span></h2>
        </div>
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr><th>강좌</th><th className="r">이번 주</th><th className="r">기준 목표</th><th className="r">지금 계획</th><th className="r">실제</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">이번 주에 배치된 강의가 없어요.</td></tr>}
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td className="strong small">{shortName(r.c)}</td>
                  <td className="r small num">{r.thisWeek.length ? fmtLectures(r.thisWeek) : '–'}</td>
                  <td className="r num">{r.base ?? '–'}{r.base != null && r.base >= r.c.totalLectures! ? <span className="muted tiny"> 완</span> : ''}</td>
                  <td className="r num">{r.planned}</td>
                  <td className="r num strong">{r.done}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny muted">기준 목표 = 처음 세운 주간 목표(주말까지 누적 강 수). 지금 계획 = 현재 계획대로 주말까지 듣게 될 누적 강 수.</p>
      </section>
      <section className="section" aria-label="요일별 강의">
        <div className="week-grid">
          {[...eachDay(w.from, w.to)].map((d) => {
            const v = state.plan.days[d] ?? {};
            const type = dayType(d);
            const isToday = d === today;
            return (
              <button key={d} className={`card week-day${isToday ? ' today' : ''}`} onClick={() => openDay(d)} aria-label={`${fmtMDW(d)} 일간 보기`}>
                <div className="week-day-head">
                  <span className="strong" style={{ color: isToday ? 'var(--blue)' : undefined }}>{fmtMDW(d)}</span>
                  <span className="tiny muted">{DAY_TYPE_LABEL[type]}</span>
                </div>
                <div className="stack" style={{ gap: 4 }}>
                  {Object.keys(v).length === 0 && <span className="small muted">{type === 'sun' ? '보충 없음 · 실모·오답' : '신규 진도 없음'}</span>}
                  {Object.entries(v).map(([cid, ns]) => {
                    const ds = doneSet(state, cid);
                    const all = ns.every((n) => ds.has(n));
                    const late = !all && d < today;
                    return (
                      <span key={cid} className="small" style={{ color: all ? 'var(--ink-56)' : undefined, textDecoration: all ? 'line-through' : undefined }}>
                        {shortName(byId.get(cid))} <span className="num">{fmtLectures(ns)}</span>{late ? <span className="strong"> · 밀림</span> : ''}
                      </span>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}

const PX = 1.15; // 1분당 픽셀
const SNAP = 5;

function DayView({ day, setDay }: { day: ISODate; setDay: (d: ISODate) => void }) {
  const { state, update, today, toast } = useStore();
  const blocks = useMemo(() => buildDay(state, day), [state, day]);
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const [drag, setDrag] = useState<{ key: string; startY: number; orig: number; cur: number } | null>(null);
  const moved = !!state.blockMoves[day] && Object.keys(state.blockMoves[day]).length > 0;
  const top = Math.min(8 * 60, ...blocks.map((b) => b.start)) - 15;
  const bottom = Math.max(22 * 60, ...blocks.map((b) => b.end)) + 15;
  const ref = useRef<HTMLDivElement>(null);

  const onDown = (e: RPointerEvent, key: string, start: number) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ key, startY: e.clientY, orig: start, cur: start });
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag) return;
    const delta = Math.round((e.clientY - drag.startY) / PX / SNAP) * SNAP;
    setDrag({ ...drag, cur: Math.max(5 * 60, Math.min(26 * 60, drag.orig + delta)) });
  };
  const onUp = () => {
    if (!drag) return;
    if (drag.cur !== drag.orig) {
      const { key, cur } = drag;
      update((d) => { (d.blockMoves[day] ??= {})[key] = cur; });
      toast(`${minToHM(cur)}로 옮겼어요.`);
    }
    setDrag(null);
  };
  const nudge = (key: string, start: number, delta: number) => update((d) => { (d.blockMoves[day] ??= {})[key] = start + delta; });

  return (
    <section className="section">
      <div className="row wrap">
        <button className="icon-btn" aria-label="이전 날" onClick={() => setDay(addDays(day, -1))} disabled={day <= PERIOD.start}><Icon name="chev-l" /></button>
        <div style={{ minWidth: 140, textAlign: 'center' }}>
          <p className="strong">{fmtMDW(day)}{day === today ? ' · 오늘' : ''}</p>
          <p className="tiny muted">{DAY_TYPE_LABEL[dayType(day)]}</p>
        </div>
        <button className="icon-btn" aria-label="다음 날" onClick={() => setDay(addDays(day, 1))} disabled={day >= PERIOD.examDay}><Icon name="chev-r" /></button>
        <span className="spacer" />
        {day !== today && <button className="btn small quiet" onClick={() => setDay(today)}>오늘</button>}
        {moved && <button className="btn small ghost" onClick={() => update((d) => { delete d.blockMoves[day]; })}>원래 시간으로</button>}
      </div>
      <p className="tiny muted">오른쪽 손잡이를 위아래로 끌면 5분 단위로 옮겨집니다. 키보드는 블록에서 ↑↓.</p>
      {blocks.length === 0 ? <div className="card muted">계획 기간 밖이에요.</div> : (
        <div className="card flush">
          <div ref={ref} className="timeline" style={{ height: (bottom - top) * PX }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            {Array.from({ length: Math.ceil((bottom - top) / 60) + 1 }, (_, i) => Math.ceil(top / 60) * 60 + i * 60).filter((m) => m < bottom).map((m) => (
              <div key={m} className="tl-hour" style={{ top: (m - top) * PX }}><span className="num">{minToHM(m)}</span></div>
            ))}
            {blocks.map((b) => {
              const start = drag?.key === b.key ? drag.cur : b.start;
              const h = Math.max(b.minutes * PX - 3, 26);
              const lectures = groupByCourse(b.lectures).map((g) => `${shortName(byId.get(g.courseId))} ${fmtLectures(g.ns)}`).join(', ');
              return (
                <div key={b.key} className={`tl-block${b.kind === 'meal' ? ' meal' : ''}${drag?.key === b.key ? ' dragging' : ''}`}
                  style={{ top: (start - top) * PX + 1, height: h }}
                  tabIndex={0}
                  aria-label={`${b.label} ${minToHM(start)}부터 ${b.minutes}분`}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp') { e.preventDefault(); nudge(b.key, b.start, -SNAP); }
                    if (e.key === 'ArrowDown') { e.preventDefault(); nudge(b.key, b.start, SNAP); }
                  }}>
                  <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                    <p className="small"><span className="num muted">{minToHM(start)}–{minToHM(start + b.minutes)}</span> <span className="strong">{b.label}</span>{b.moved ? <span className="tiny muted"> · 옮김</span> : ''}</p>
                    {h > 40 && (lectures || b.fallback) && <p className="tiny muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lectures || b.fallback}</p>}
                  </div>
                  <span className="tl-grip" aria-hidden onPointerDown={(e) => onDown(e, b.key, b.start)}><Icon name="grip" /></span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

interface Preview {
  next: AppState;
  rows: { c: Course; before: string; after: string; changed: boolean }[];
  criticalLate: number;
  criticalMarch: number;
  toMarch: { c: Course; n: number }[];
  overflow: { c: Course; ns: number[] }[];
  criticalFirst: boolean;
}

function finishLabel(s: AppState, id: string) {
  const f = expectedFinish(s, id);
  if (f === 'done') return '완강';
  if (f === 'overflow') return '3/24 이후';
  return f ? fmtMD(f) : '–';
}

function buildPreview(state: AppState, from: ISODate, today: ISODate): Preview {
  const plan = rebuildPlan(state, from, today);
  const next: AppState = { ...state, plan };
  const courses = state.courses.filter(isPlannable);
  const rows = courses.map((c) => {
    const before = finishLabel(state, c.id);
    const after = finishLabel(next, c.id);
    return { c, before, after, changed: before !== after };
  });
  let criticalLate = 0;
  let criticalMarch = 0;
  const toMarchMap = new Map<string, number>();
  const byId = new Map(courses.map((c) => [c.id, c]));
  for (const [cid, ns] of Object.entries(plan.overflow)) {
    const c = byId.get(cid);
    if (c) criticalLate += ns.filter((n) => isCritical(c, n, state.settings)).length;
  }
  for (const [d, v] of Object.entries(plan.days)) {
    if (d < '2027-03-01' || d < from) continue;
    for (const [cid, ns] of Object.entries(v)) {
      const c = byId.get(cid);
      if (!c) continue;
      criticalMarch += ns.filter((n) => isCritical(c, n, state.settings)).length;
      toMarchMap.set(cid, (toMarchMap.get(cid) ?? 0) + ns.length);
    }
  }
  return {
    next,
    rows,
    criticalLate,
    criticalMarch,
    toMarch: [...toMarchMap].map(([id, n]) => ({ c: byId.get(id)!, n })),
    overflow: Object.entries(plan.overflow).map(([id, ns]) => ({ c: byId.get(id)!, ns })).filter((x) => x.c),
    criticalFirst: plan.criticalFirst,
  };
}

function ReschedSheet({ onClose }: { onClose: () => void }) {
  const { state, update, today, toast } = useStore();
  const [from, setFrom] = useState<'today' | 'tomorrow'>('tomorrow');
  const fromDate = from === 'today' ? today : addDays(today, 1);
  const start = fromDate < PERIOD.start ? PERIOD.start : fromDate;
  const overdue = useMemo(() => overdueItems(state, today), [state, today]);
  const p = useMemo(() => buildPreview(state, start, today), [state, start, today]);
  const changed = p.rows.filter((r) => r.changed);

  return (
    <Sheet title="자동 재배치 미리보기" onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="row wrap">
          <Seg label="시작일" value={from} onChange={setFrom} options={[{ value: 'today', label: '오늘부터' }, { value: 'tomorrow', label: '내일부터' }]} />
          <span className="small muted">밀린 강의 {overdue.length}개 · {fmtMDW(start)}부터 다시 채움</span>
        </div>

        <div className="notice" style={{ borderColor: p.criticalLate ? 'var(--ink)' : undefined }}>
          <Icon name={p.criticalLate ? 'alert' : 'check'} />
          <div>
            <p className="strong">
              {p.criticalLate
                ? `3/24 학평 범위 ${p.criticalLate}강이 3/23까지 자리가 없어요`
                : '3/24 학평 범위는 3/23까지 모두 배치돼요'}
            </p>
            <p className="small muted">
              {p.criticalMarch > 0 ? `그중 ${p.criticalMarch}강은 3월(학기 중)에 들어갑니다. ` : ''}
              {p.criticalFirst ? '자리가 모자라 학평 범위(수학 대수·미적·순열과 조합)를 먼저 배치하는 순서로 바꿨어요.' : '우선순위: 학평 범위 → J&B → 통사 개념 → 국어 → 그 밖(IDEA 확통 뒷부분·CROSS OUT).'}
            </p>
          </div>
        </div>

        <div>
          <h3 style={{ marginBottom: 8 }}>예상 완강일</h3>
          <div className="card flush table-wrap">
            <table className="table">
              <thead><tr><th>강좌</th><th className="r">지금</th><th className="r">재배치 후</th></tr></thead>
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.c.id}>
                    <td className="small strong">{shortName(r.c)}</td>
                    <td className="r small num muted">{r.before}</td>
                    <td className={`r small num${r.changed ? ' strong' : ''}`}>{r.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ marginTop: 6 }}>{changed.length ? `${changed.length}개 강좌의 완강일이 바뀝니다.` : '완강일 변화 없음.'}</p>
        </div>

        {(p.toMarch.length > 0 || p.overflow.length > 0) && (
          <div className="stack small">
            {p.toMarch.length > 0 && <p><span className="strong">3월로 넘어감</span> · {p.toMarch.map((x) => `${shortName(x.c)} ${x.n}강`).join(', ')}</p>}
            {p.overflow.length > 0 && <p><span className="strong">3/24 이후로 밀림</span> · {p.overflow.map((x) => `${shortName(x.c)} ${x.ns.length}강`).join(', ')}</p>}
          </div>
        )}

        <div className="row">
          <span className="spacer" />
          <button className="btn quiet" onClick={onClose}>취소</button>
          <button className="btn" onClick={() => { update((d) => { d.plan = p.next.plan; }); toast('새 계획으로 바꿨어요.'); onClose(); }}>이대로 확정</button>
        </div>
      </div>
    </Sheet>
  );
}
