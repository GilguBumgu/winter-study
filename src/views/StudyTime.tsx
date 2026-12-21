import { useState } from 'react';
import { useNow, useStore } from '../store';
import { Bar, Icon, Seg } from '../components/ui';
import { fmtClock, pauseTimer, resumeTimer, startTimer, stopTimer, timerElapsedMs } from '../lib/actions';
import { addDays, eachDay, fmtDuration, fmtMD, fmtMDW, mondayOf, weekday, WEEKDAY_KO, type ISODate } from '../lib/date';
import { minutesBySubject, minutesOn } from '../lib/stats';
import { SUBJECTS, SUBJECT_NAME, type SubjectId } from '../types';

export default function StudyTime() {
  const { state, update, today, toast } = useStore();
  const now = useNow(!!state.timer?.runningSince);
  const [subject, setSubject] = useState<SubjectId>(state.timer?.subject ?? 'math');
  const timer = state.timer;
  const elapsed = timerElapsedMs(state, now);
  const liveMin = timer ? Math.floor(elapsed / 60000) : 0;
  const target = state.settings.dailyTargetHours * 60;
  const todayMin = minutesOn(state, today) + liveMin;

  const mon = mondayOf(today);
  const days = [...eachDay(mon, addDays(mon, 6))];
  const weekMins = days.map((d) => minutesOn(state, d) + (d === today ? liveMin : 0));
  const weekTotal = weekMins.reduce((a, b) => a + b, 0);
  const bySubj = minutesBySubject(state, mon, addDays(mon, 6));
  if (timer) bySubj[timer.subject] += liveMin;
  const subjTotal = Object.values(bySubj).reduce((a, b) => a + b, 0);

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>공부시간</h1>
          <p>하루 목표 {state.settings.dailyTargetHours}시간. 타이머는 새로고침하거나 앱을 닫아도 이어집니다.</p>
        </div>
      </div>

      <section className="card stack" style={{ gap: 18 }} aria-label="타이머">
        <Seg label="과목" value={timer?.subject ?? subject} onChange={(s) => { setSubject(s); if (timer) update((d) => startTimer(d, s)); }}
          options={SUBJECTS.map((s) => ({ value: s.id, label: s.name }))} />
        <div className="row wrap" style={{ gap: 20 }}>
          <div style={{ flex: '1 1 200px' }}>
            <p className="display num" style={{ fontSize: 'clamp(48px, 8vw, 72px)', lineHeight: 1 }} aria-live="off">{fmtClock(elapsed)}</p>
            <p className="small muted" style={{ marginTop: 6 }}>
              {timer ? `${SUBJECT_NAME[timer.subject]} · ${timer.runningSince ? '기록 중' : '일시정지'}` : '시작 버튼을 누르면 기록됩니다'}
            </p>
          </div>
          <div className="row">
            {!timer && <button className="btn" onClick={() => update((d) => startTimer(d, subject))}><Icon name="play" />시작</button>}
            {timer?.runningSince && <button className="btn ghost" onClick={() => update((d) => pauseTimer(d))}><Icon name="pause" />일시정지</button>}
            {timer && !timer.runningSince && <button className="btn ghost" onClick={() => update((d) => resumeTimer(d))}><Icon name="play" />계속</button>}
            {timer && (
              <button className="btn" onClick={() => {
                let m = 0;
                update((d) => { m = stopTimer(d); });
                toast(m >= 1 || elapsed >= 60000 ? '기록을 저장했어요.' : '1분 미만이라 저장하지 않았어요.');
              }}><Icon name="stop" />종료</button>
            )}
          </div>
        </div>
      </section>

      <section className="section" aria-label="오늘">
        <div className="section-head"><h2>오늘</h2><span className="num strong">{fmtDuration(todayMin)} <span className="muted" style={{ fontWeight: 400 }}>/ {fmtDuration(target)}</span></span></div>
        <Bar value={todayMin / target} thick label="오늘 목표 대비" />
      </section>

      <section className="section" aria-label="이번 주">
        <div className="section-head"><h2>이번 주</h2><span className="num strong">{fmtDuration(weekTotal)}</span></div>
        <div className="card">
          <WeekChart days={days} mins={weekMins} target={target} today={today} />
        </div>
      </section>

      <section className="section" aria-label="과목 비율">
        <div className="section-head"><h2>과목 비율 <span className="muted small" style={{ fontFamily: 'var(--font-body)', fontWeight: 400 }}>이번 주</span></h2></div>
        <div className="card stack" style={{ gap: 14 }}>
          {subjTotal === 0 ? <p className="muted small">아직 기록이 없어요.</p> : SUBJECTS.map((s) => ({ s, m: bySubj[s.id] })).sort((a, b) => b.m - a.m).map(({ s, m }) => (
            <div key={s.id} className="row" style={{ gap: 16 }}>
              <span className="strong small" style={{ width: 64, flex: 'none' }}>{s.name}</span>
              <div style={{ flex: 1 }}><Bar value={m / subjTotal} thick label={`${s.name} 비율`} /></div>
              <span className="num small" style={{ width: 112, textAlign: 'right' }}>{fmtDuration(m)} · {Math.round((m / subjTotal) * 100)}%</span>
            </div>
          ))}
        </div>
      </section>

      <div className="two-col">
        <ManualEntry />
        <VocabLog />
      </div>

      <SessionList />
    </div>
  );
}

function WeekChart({ days, mins, target, today }: { days: ISODate[]; mins: number[]; target: number; today: ISODate }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 160;
  const max = Math.max(target, ...mins) * 1.08;
  const T = 24; // 목표선 라벨 자리
  const y = (m: number) => T + H - (m / max) * H;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 700 ${T + H + 28}`} width="100%" role="img" aria-label="이번 주 요일별 공부시간 막대 차트">
        <line x1="0" x2="700" y1={y(target)} y2={y(target)} stroke="#86868b" strokeDasharray="4 4" strokeWidth="1" />
        <text x="696" y={y(target) - 6} textAnchor="end" fontSize="12" fill="#6e6e73">목표 {target / 60}시간</text>
        <line x1="0" x2="700" y1={T + H} y2={T + H} stroke="#e0e0e0" />
        {days.map((d, i) => {
          const cx = 50 + i * 100;
          const h = T + H - y(mins[i]);
          const B = T + H;
          const r = Math.min(4, h);
          return (
            <g key={d} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setHover(i)}>
              <rect x={cx - 50} y={0} width={100} height={T + H + 28} fill="transparent" />
              {h > 0 && <path d={`M${cx - 18},${B} V${B - h + r} Q${cx - 18},${B - h} ${cx - 18 + r},${B - h} H${cx + 18 - r} Q${cx + 18},${B - h} ${cx + 18},${B - h + r} V${B} Z`}
                fill={d === today ? '#0066cc' : hover === i ? '#4d94db' : '#99c2eb'} />}
              <text x={cx} y={T + H + 20} textAnchor="middle" fontSize="13" fill={d === today ? '#0066cc' : '#6e6e73'} fontWeight={d === today ? 600 : 400}>{WEEKDAY_KO[weekday(d)]}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${((50 + hover * 100) / 700) * 100}%` }}>
          <span className="strong">{fmtMDW(days[hover])}</span> {fmtDuration(mins[hover])}
        </div>
      )}
      <table className="sr-only">
        <caption>요일별 공부시간</caption>
        <tbody>{days.map((d, i) => <tr key={d}><th>{fmtMDW(d)}</th><td>{fmtDuration(mins[i])}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function ManualEntry() {
  const { update, today, toast } = useStore();
  const [subject, setSubject] = useState<SubjectId>('math');
  const [date, setDate] = useState<ISODate>(today);
  const [h, setH] = useState('');
  const [m, setM] = useState('');
  const add = () => {
    const minutes = (Number(h) || 0) * 60 + (Number(m) || 0);
    if (minutes <= 0 || minutes > 16 * 60) { toast('시간을 0분보다 크고 16시간 이하로 입력해 주세요.'); return; }
    update((d) => { d.sessions.push({ id: `m${Date.now()}`, subject, date, start: Date.now(), minutes, manual: true }); });
    setH(''); setM('');
    toast(`${SUBJECT_NAME[subject]} ${fmtDuration(minutes)} 추가했어요.`);
  };
  return (
    <section className="section">
      <h2>직접 입력</h2>
      <div className="card stack" style={{ gap: 12 }}>
        <label className="field">과목
          <select className="input" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)}>
            {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">날짜<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ flex: 1 }}>시간<input className="input num" type="number" inputMode="numeric" min={0} value={h} onChange={(e) => setH(e.target.value)} placeholder="0" /></label>
          <label className="field" style={{ flex: 1 }}>분<input className="input num" type="number" inputMode="numeric" min={0} max={59} value={m} onChange={(e) => setM(e.target.value)} placeholder="0" /></label>
        </div>
        <button className="btn" onClick={add}><Icon name="plus" />추가</button>
      </div>
    </section>
  );
}

function VocabLog() {
  const { state, update, today } = useStore();
  const v = state.vocab[today] ?? { score: null, total: null };
  const set = (k: 'score' | 'total', val: string) =>
    update((d) => { const cur = (d.vocab[today] ??= { score: null, total: null }); cur[k] = val === '' ? null : Math.max(0, Number(val)); });
  const recent = Object.entries(state.vocab).filter(([, x]) => x.score != null).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 7);
  return (
    <section className="section">
      <h2>영어 단어 시험</h2>
      <div className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ flex: 1 }}>오늘 맞은 개수<input className="input num" type="number" inputMode="numeric" value={v.score ?? ''} onChange={(e) => set('score', e.target.value)} /></label>
          <label className="field" style={{ flex: 1 }}>전체 개수<input className="input num" type="number" inputMode="numeric" value={v.total ?? ''} onChange={(e) => set('total', e.target.value)} /></label>
        </div>
        {recent.length > 0 ? (
          <div className="list small">
            {recent.map(([d, x]) => (
              <div key={d} className="row" style={{ padding: '8px 0' }}>
                <span className="muted num" style={{ width: 72 }}>{fmtMD(d)}</span>
                <span className="num strong">{x.score}{x.total ? `/${x.total}` : ''}</span>
                <span className="spacer" />
                {x.total ? <span className="num muted">{Math.round(((x.score ?? 0) / x.total) * 100)}%</span> : null}
              </div>
            ))}
          </div>
        ) : <p className="small muted">점수를 넣으면 최근 7일 기록이 여기 쌓입니다.</p>}
      </div>
    </section>
  );
}

function SessionList() {
  const { state, update, today } = useStore();
  const list = state.sessions.filter((s) => s.date >= addDays(today, -6)).sort((a, b) => b.start - a.start).slice(0, 30);
  if (!list.length) return null;
  return (
    <section className="section">
      <h2>최근 기록</h2>
      <div className="card flush list">
        {list.map((s) => (
          <div key={s.id} className="row small" style={{ padding: '4px 8px 4px 20px' }}>
            <span className="num muted" style={{ width: 80 }}>{fmtMDW(s.date)}</span>
            <span className="strong" style={{ width: 72 }}>{SUBJECT_NAME[s.subject]}</span>
            <span className="num">{fmtDuration(s.minutes)}</span>
            {s.manual && <span className="tiny muted">직접 입력</span>}
            <span className="spacer" />
            <button className="link-btn" style={{ color: 'var(--ink-56)', fontWeight: 400 }} aria-label={`${fmtMDW(s.date)} ${SUBJECT_NAME[s.subject]} 기록 삭제`}
              onClick={() => { if (confirm('이 기록을 지울까요?')) update((d) => { d.sessions = d.sessions.filter((x) => x.id !== s.id); }); }}>삭제</button>
          </div>
        ))}
      </div>
    </section>
  );
}
