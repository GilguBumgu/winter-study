import { useMemo, useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet, fmtLectures, fmtUnits, shortName } from '../components/ui';
import { MonthCal, fmtMonth, monthOf, shiftMonth, type DayMark } from '../components/MonthCal';
import { EXAMS, SCHOOL_EVENTS } from '../data/seed';
import { eventsOn, evTime } from '../lib/events';
import { PERIOD, WEEKS } from '../data/seed';
import { addDays, eachDay, fmtMD, fmtMDW, minToHM, type ISODate } from '../lib/date';
import { DAY_TYPE_LABEL, dayType, isListDay } from '../lib/schedule';
import { addTodayEvent, dropTodayEvent } from '../lib/sleep';
import { baselineCounter, doneSet, expectedFinish, isCritical, isPlannable, overdueItems, rebuildPlan } from '../lib/planner';
import { buildDay, groupByCourse } from '../lib/day';
import type { AppState, CalEvent, Course } from '../types';

export default function Planner({ params, go }: { params: URLSearchParams; go: (r: string) => void }) {
  const { today } = useStore();
  const v0 = params.get('view');
  const [view, setView] = useState<'month' | 'week' | 'day'>(v0 === 'day' ? 'day' : v0 === 'month' ? 'month' : 'week');
  const initialWeek = WEEKS.find((w) => today >= w.from && today <= w.to)?.id ?? WEEKS[0].id;
  const [week, setWeek] = useState(initialWeek);
  const [day, setDay] = useState<ISODate>(today < PERIOD.start ? PERIOD.start : today);
  const [resched, setResched] = useState(params.get('resched') === '1');

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>계획표</h1>
          
        </div>
        <div className="row wrap">
          <Seg label="보기" value={view} onChange={setView} options={[{ value: 'month', label: '월간' }, { value: 'week', label: '주간' }, { value: 'day', label: '일간' }]} />
          <button className="btn" onClick={() => setResched(true)}>자동 재배치</button>
        </div>
      </div>
      {view === 'month'
        ? <MonthView openDay={(d) => { setDay(d); setView('day'); }} />
        : view === 'week'
          ? <WeekView week={week} setWeek={setWeek} openDay={(d) => { setDay(d); setView('day'); }} />
          : <DayView day={day} setDay={setDay} />}
      {resched && <ReschedSheet onClose={() => { setResched(false); if (params.get('resched')) go('plan'); }} />}
    </div>
  );
}

function MonthView({ openDay }: { openDay: (d: ISODate) => void }) {
  const { state, today } = useStore();
  const [month, setMonth] = useState(monthOf(today < PERIOD.start ? PERIOD.start : today));
  const [layer, setLayer] = useState<'all' | 'study' | 'mine'>('all');
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const marks: Record<ISODate, DayMark> = {};
  const first = `${month}-01`;
  const from = addDays(first, -7), to = addDays(first, 42);
  for (const d of eachDay(from, to)) {
    const m: DayMark = { items: [] };
    const school = SCHOOL_EVENTS.find((e) => d >= e.from && d <= e.to && e.from === e.to);
    const exam = EXAMS.find((e) => e.date === d);
    if (exam) m.items!.push({ text: exam.name, tone: 'exam' });
    if (layer !== 'study') for (const e of eventsOn(state.events, d)) m.items!.push({ text: `${e.start ? `${e.start} ` : ''}${e.title}`, tone: 'event' });
    if (layer !== 'mine') {
      const v = state.plan.days[d] ?? {};
      for (const [cid, ns] of Object.entries(v)) {
        const done = doneSet(state, cid);
        const all = ns.every((n) => done.has(n));
        m.items!.push({ text: `${shortName(byId.get(cid))} ${fmtUnits(byId.get(cid), ns)}`, tone: all ? 'done' : d < today ? 'late' : 'plan' });
      }
    }
    if (school) m.note = school.label;
    else if (d === PERIOD.vacationStart) m.note = '방학 시작';
    if (m.items!.length || m.note) marks[d] = m;
  }
  const [edit, setEdit] = useState<CalEvent | null>(null);
  const mine = state.events.filter((e) => e.date.slice(0, 7) === month || (e.endDate ?? e.date).slice(0, 7) === month);
  return (
    <>
      <div className="row wrap" style={{ gap: 12 }}>
        <div className="week-nav" style={{ flex: '1 1 260px' }}>
          <button className="icon-btn" aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chev-l" /></button>
          <h2 style={{ flex: 1, textAlign: 'center' }}>{fmtMonth(month)}</h2>
          <button className="icon-btn" aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chev-r" /></button>
        </div>
        <Seg label="표시" value={layer} onChange={setLayer} options={[{ value: 'all', label: '전부' }, { value: 'study', label: '공부 계획' }, { value: 'mine', label: '내 일정' }]} />
      </div>
      <div className="card flush" style={{ padding: 12 }}>
        <MonthCal month={month} marks={marks} today={today} onDay={openDay} maxItems={4} />
      </div>
      <div className="cal-legend">
        <span><i style={{ background: 'var(--blue-tint)' }} />공부 계획(강의)</span>
        <span><i style={{ background: 'transparent' }} />내 일정(캘린더)</span>
        <span><i style={{ background: 'var(--ink)' }} />시험</span>
        <span>날짜를 누르면 그날 시간표</span>
      </div>
      <section className="section">
        <h2>이번 달 내 일정</h2>
        {mine.length === 0
          ? <p className="small muted">일정 없음</p>
          : (
            <div className="card flush list">
              {mine.sort((a, b) => (a.date + (a.start ?? '') < b.date + (b.start ?? '') ? -1 : 1)).map((e) => (
                <button key={e.id} type="button" className="row small ev-row" aria-label={`${fmtMDW(e.date)} ${e.title} 고치기`} onClick={() => setEdit(e)}>
                  <span className="num muted" style={{ minWidth: 58, flex: 'none' }}>{fmtMDW(e.date)}{e.endDate && e.endDate !== e.date ? `–${fmtMD(e.endDate)}` : ''}</span>
                  <span className="num muted" style={{ minWidth: 86, flex: 'none' }}>{evTime(e)}</span>
                  <span className="strong" style={{ flex: 1, minWidth: 0 }}>{e.title}</span>
                  <span className="muted">{e.calendar ?? ''}{e.busy === false ? ' · 표시만' : ''}</span>
                </button>
              ))}
            </div>
          )}
        <EventAdder />
        {edit && <EventSheet ev={edit} onClose={() => setEdit(null)} />}
      </section>
    </>
  );
}

function EventAdder() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}><Icon name="plus" />일정 직접 추가</button>
      {open && <EventSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** 내 일정 추가·고치기. 같은 묶음(방과후 등)은 시각을 한 번에 바꿀 수 있다 */
function EventSheet({ ev, onClose }: { ev?: CalEvent; onClose: () => void }) {
  const { state, update, today, toast } = useStore();
  const [f, setF] = useState({
    title: ev?.title ?? '', date: ev?.date ?? today, start: ev?.start ?? '', end: ev?.end ?? '', calendar: ev ? ev.calendar ?? '' : '개인', busy: ev?.busy !== false, flow: !!ev?.flow,
  });
  const mates = ev?.series ? state.events.filter((e) => e.series === ev.series).length : 1;
  const [all, setAll] = useState(mates > 1);
  const hit = (e: CalEvent) => e.id === ev?.id || (all && !!ev?.series && e.series === ev.series);
  const badTime = !!f.end && (!f.start || f.end <= f.start) && !(ev?.endDate && ev.endDate !== ev.date);
  // 오늘 일정이 얽혔을 때만 오늘부터, 아니면 내일부터 다시 짠다(오늘 체크한 강이 사라지지 않게)
  const hadToday = state.events.some((e) => hit(e) && eventsOn([e], today).length > 0);
  const replan = (d: AppState, had: boolean) => {
    d.plan = rebuildPlan(d, had || (!ev && f.date === today) || d.events.some((e) => hit(e) && eventsOn([e], today).length > 0) ? today : addDays(today, 1), today);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!f.title.trim() || !f.date || badTime) return;
    update((d) => {
      const next = { title: f.title.trim(), start: f.start || undefined, end: f.end || undefined, calendar: f.calendar || undefined, busy: f.busy, flow: f.busy && f.flow && !!f.start };
      if (ev && dropTodayEvent(d, ev.id, today)) {
        const x: CalEvent = { ...ev, ...next, date: f.date };
        if (f.date === today && !x.flow && addTodayEvent(d, x, today, Date.now())) return;
        d.events.push(x);
      } else if (ev) for (const x of d.events) { if (hit(x)) Object.assign(x, next, x.id === ev.id ? { date: f.date } : {}); }
      else {
        const x: CalEvent = { id: `e${Date.now()}`, date: f.date, ...next, source: 'manual' };
        if (f.date === today && !x.flow && addTodayEvent(d, x, today, Date.now())) return;
        d.events.push(x);
      }
      replan(d, hadToday);
    });
    toast(ev ? '일정 수정 · 계획 재배치됨' : f.busy ? '일정 추가 · 계획 재배치됨' : '일정 추가됨');
    onClose();
  };
  const remove = () => {
    if (!window.confirm(all && mates > 1 ? `'${ev!.title}' 일정 ${mates}개 모두 삭제?` : `'${ev!.title}' 일정 삭제?`)) return;
    update((d) => { if (ev && dropTodayEvent(d, ev.id, today)) return; d.events = d.events.filter((x) => !hit(x)); replan(d, hadToday); });
    toast('일정 삭제 · 계획 재배치됨');
    onClose();
  };
  const box = { width: 20, height: 20, flex: 'none' };
  return (
    <Sheet title={ev ? '내 일정 고치기' : '내 일정 추가'} onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={save}>
        <label className="field">제목<input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus={!ev} /></label>
        <div className="form-grid">
          <label className="field">날짜<input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label className="field">시작 (비우면 종일)<input className="input" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label className="field">끝<input className="input" type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
          <label className="field">캘린더<input className="input" value={f.calendar} onChange={(e) => setF({ ...f, calendar: e.target.value })} /></label>
        </div>
        {badTime && <p className="small" role="alert">종료 시각이 시작보다 빠름</p>}
        {mates > 1 && <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={box} />같은 일정 {mates}개를 한꺼번에 (날짜는 이 일정만 바뀜)</label>}
        <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={f.busy} onChange={(e) => setF({ ...f, busy: e.target.checked })} style={box} />이 시간엔 공부 못 함</label>
        {f.busy && f.start && <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={f.flow} onChange={(e) => setF({ ...f, flow: e.target.checked })} style={box} />겹친 공부를 그날 앞뒤 시간으로 옮기기 (끄면 다른 날로)</label>}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" type="submit" disabled={badTime}>{ev ? '저장' : '추가'}</button>
          {ev && <button className="btn quiet" type="button" onClick={remove}>지우기</button>}
        </div>
      </form>
    </Sheet>
  );
}

function WeekView({ week, setWeek, openDay }: { week: string; setWeek: (w: string) => void; openDay: (d: ISODate) => void }) {
  const { state, today } = useStore();
  const wi = Math.max(0, WEEKS.findIndex((x) => x.id === week));
  const w = WEEKS[wi];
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
      <section className="section">
        <div className="week-nav">
          <button className="icon-btn" aria-label="이전 주" disabled={wi === 0} onClick={() => setWeek(WEEKS[wi - 1].id)}><Icon name="chev-l" /></button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2>{w.label}</h2>
            <p className="small muted">{fmtMDW(w.from)} – {fmtMDW(w.to)}{w.note ? ` · ${w.note}` : ''}</p>
          </div>
          <button className="icon-btn" aria-label="다음 주" disabled={wi === WEEKS.length - 1} onClick={() => setWeek(WEEKS[wi + 1].id)}><Icon name="chev-r" /></button>
        </div>
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr><th>강좌</th><th className="r">이번 주</th><th className="r">기준 목표</th><th className="r">지금 계획</th><th className="r">실제</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">이번 주 강의 없음</td></tr>}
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
                  {Object.keys(v).length === 0 && <span className="small muted">{type === 'sun' ? '보충 없음 · 오답노트 정리' : '신규 진도 없음'}</span>}
                  {Object.entries(v).map(([cid, ns]) => {
                    const ds = doneSet(state, cid);
                    const all = ns.every((n) => ds.has(n));
                    const late = !all && d < today;
                    return (
                      <span key={cid} className="small" style={{ color: all ? 'var(--ink-56)' : undefined, textDecoration: all ? 'line-through' : undefined }}>
                        {shortName(byId.get(cid))} <span className="num">{fmtUnits(byId.get(cid), ns)}</span>{late ? <span className="strong"> · 밀림</span> : ''}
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
  const list = isListDay(day);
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
      toast(`${minToHM(cur)}로 이동`);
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
      {!list && <p className="tiny muted">오른쪽 손잡이로 이동(5분 단위)</p>}
      {blocks.length === 0 ? <div className="card muted">계획 기간 밖</div> : list ? (
        <div className="card flush list">
          {blocks.map((b) => (
            <div key={b.key} style={{ padding: '12px 20px' }}>
              <p className="strong">{b.label}{b.sub && <span className="muted small" style={{ fontWeight: 400 }}> · {b.sub}</span>}{(b.kind === 'coach' || b.kind === 'event') && <span className="muted small num" style={{ fontWeight: 400 }}> · {b.end - b.start >= 1440 ? '종일' : `${minToHM(b.start)}–${minToHM(b.end)}`}</span>}</p>
              {b.lectures.length > 0 && <p className="small muted">{groupByCourse(b.lectures).map((g) => `${shortName(byId.get(g.courseId))} ${fmtUnits(byId.get(g.courseId), g.ns)}`).join(', ')}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="card flush">
          <div ref={ref} className="timeline" style={{ height: (bottom - top) * PX }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            {Array.from({ length: Math.ceil((bottom - top) / 60) + 1 }, (_, i) => Math.ceil(top / 60) * 60 + i * 60).filter((m) => m < bottom).map((m) => (
              <div key={m} className="tl-hour" style={{ top: (m - top) * PX }}><span className="num">{minToHM(m)}</span></div>
            ))}
            {blocks.map((b) => {
              const start = drag?.key === b.key ? drag.cur : b.start;
              const h = Math.max(b.minutes * PX - 3, 26);
              const lectures = groupByCourse(b.lectures).map((g) => `${shortName(byId.get(g.courseId))} ${fmtUnits(byId.get(g.courseId), g.ns)}`).join(', ');
              return (
                <div key={b.key} className={`tl-block${b.kind === 'meal' || b.kind === 'event' ? ' meal' : ''}${drag?.key === b.key ? ' dragging' : ''}`}
                  style={{ top: (start - top) * PX + 1, height: h }}
                  tabIndex={0}
                  aria-label={`${b.label} ${minToHM(start)}부터 ${b.minutes}분`}
                  onKeyDown={(e) => {
                    if (b.kind === 'event') return;
                    if (e.key === 'ArrowUp') { e.preventDefault(); nudge(b.key, b.start, -SNAP); }
                    if (e.key === 'ArrowDown') { e.preventDefault(); nudge(b.key, b.start, SNAP); }
                  }}>
                  <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                    <p className="small"><span className="num muted">{minToHM(start)}–{minToHM(start + b.minutes)}{b.period ? ` ${b.period}` : ''}</span> <span className="strong">{b.label}</span>{b.moved ? <span className="tiny muted"> · 옮김</span> : ''}</p>
                    {h > 40 && (lectures || b.fallback) && <p className="tiny muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lectures || b.fallback}</p>}
                  </div>
                  {b.kind !== 'event' && <span className="tl-grip" aria-hidden onPointerDown={(e) => onDown(e, b.key, b.start)}><Icon name="grip" /></span>}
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
                ? `3/24 학평 범위 ${p.criticalLate}강 배치 불가(3/23까지)`
                : '3/24 학평 범위 전부 배치 가능'}
            </p>
            <p className="small muted">
              {p.criticalMarch > 0 ? `3월(학기 중) ${p.criticalMarch}강. ` : ''}
              {p.criticalFirst ? '시간 부족 · 학평 범위(대수·미적·순열과 조합) 우선 배치' : '우선순위: 학평 범위 → J&B → 통사 개념 → 국어 → 그 밖(IDEA 확통 뒷부분·CROSS OUT).'}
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
          <p className="tiny muted" style={{ marginTop: 6 }}>{changed.length ? `${changed.length}개 강좌 완강일 변경` : '완강일 변화 없음'}</p>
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
          <button className="btn" onClick={() => { update((d) => { d.plan = p.next.plan; }); toast('새 계획 적용됨'); onClose(); }}>이대로 확정</button>
        </div>
      </div>
    </Sheet>
  );
}
