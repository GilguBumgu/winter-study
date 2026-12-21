import { useState } from 'react';
import { useNow, useStore } from '../store';
import { Check, Icon } from '../components/ui';
import { setBlockDone } from '../lib/actions';
import { DayTimeline, ManualEntry, SessionSheet, TimerPanel } from '../components/Timer';
import { addDays, eachDay, fmtDuration, fmtMD, fmtMDW, mondayOf, weekday, WEEKDAY_KO, type ISODate } from '../lib/date';
import { minutesBySubject } from '../lib/stats';
import { msOn } from '../lib/studyday';
import { SUBJECTS, SUBJECT_COLOR, SUBJECT_NAME, type Session } from '../types';

export default function StudyTime() {
  const { state, today } = useStore();
  const now = useNow(!!state.timer?.runningSince, 30_000);
  const [day, setDay] = useState<ISODate>(today);
  const target = state.settings.dailyTargetHours * 60;
  const mon = mondayOf(today);
  const days = [...eachDay(mon, addDays(mon, 6))];
  const weekMins = days.map((d) => Math.round(msOn(state.sessions, d, state.timer, now) / 60000));
  const weekTotal = weekMins.reduce((a, b) => a + b, 0);
  const bySubj = minutesBySubject(state, mon, addDays(mon, 6));
  const subjTotal = Object.values(bySubj).reduce((a, b) => a + b, 0);

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>공부시간</h1>
          <p>과목을 누르면 바로 측정. 새벽 5시 전 기록은 전날로 셉니다. 새로고침하거나 앱을 닫아도 이어집니다.</p>
        </div>
      </div>

      <TimerPanel />

      <section className="section" aria-label="하루 타임라인">
        <div className="section-head">
          <h2>하루 타임라인</h2>
          <div className="row" style={{ gap: 4 }}>
            <button className="icon-btn" aria-label="전날" onClick={() => setDay(addDays(day, -1))}><Icon name="chev-l" /></button>
            <span className="small strong num" style={{ minWidth: 76, textAlign: 'center' }}>{fmtMDW(day)}</span>
            <button className="icon-btn" aria-label="다음 날" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><Icon name="chev-r" /></button>
          </div>
        </div>
        <div className="card"><DayTimeline day={day} /></div>
        <p className="tiny muted">막대를 누르면 메모·강 번호를 보고 시간을 고치거나 지울 수 있어요(잘못 켜 둔 기록 정리용).</p>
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
            <div key={s.id} className="subj-ratio">
              <span className="strong small">{s.name}</span>
              <div className="bar thick" role="progressbar" aria-label={`${s.name} 비율`} aria-valuenow={Math.round((m / subjTotal) * 100)} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${(m / subjTotal) * 100}%`, background: SUBJECT_COLOR[s.id] }} />
              </div>
              <span className="num small">{fmtDuration(m)} · {Math.round((m / subjTotal) * 100)}%</span>
            </div>
          ))}
        </div>
      </section>

      <div className="two-col">
        <section className="section">
          <h2>직접 입력</h2>
          <div className="card"><ManualEntry /></div>
        </section>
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
        <line x1="0" x2="700" y1={y(target)} y2={y(target)} stroke="var(--chart-line)" strokeDasharray="4 4" strokeWidth="1" />
        <text x="696" y={y(target) - 6} textAnchor="end" fontSize="12" fill="var(--ink-56)">목표 {target / 60}시간</text>
        <line x1="0" x2="700" y1={T + H} y2={T + H} stroke="var(--hair)" />
        {days.map((d, i) => {
          const cx = 50 + i * 100;
          const h = T + H - y(mins[i]);
          const B = T + H;
          const r = Math.min(4, h);
          return (
            <g key={d} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setHover(i)}>
              <rect x={cx - 50} y={0} width={100} height={T + H + 28} fill="transparent" />
              {h > 0 && <path d={`M${cx - 18},${B} V${B - h + r} Q${cx - 18},${B - h} ${cx - 18 + r},${B - h} H${cx + 18 - r} Q${cx + 18},${B - h} ${cx + 18},${B - h + r} V${B} Z`}
                fill={d === today ? 'var(--chart-now)' : hover === i ? 'var(--chart-hover)' : 'var(--chart-bar)'} />}
              <text x={cx} y={T + H + 20} textAnchor="middle" fontSize="13" fill={d === today ? 'var(--chart-now)' : 'var(--ink-56)'} fontWeight={d === today ? 600 : 400}>{WEEKDAY_KO[weekday(d)]}</text>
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

/** 영어 단어: 점수 대신 했는지만(오늘 화면의 '영어 단어' 블록 체크) */
function VocabLog() {
  const { state, update, today } = useStore();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const isDone = (d: string) => !!state.blockDone[d]?.vocab;
  const streak = (() => { let n = 0; for (let d = isDone(today) ? today : addDays(today, -1); isDone(d); d = addDays(d, -1)) n++; return n; })();
  return (
    <section className="section">
      <h2>영어 단어</h2>
      <div className="card stack" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 12 }}>
          <Check on={isDone(today)} label="오늘 영어 단어 했음" onToggle={() => update((d) => setBlockDone(d, today, 'vocab', !isDone(today)))} />
          <span className="strong">{isDone(today) ? '오늘 단어 했어요' : '오늘 단어 아직'}</span>
          <span className="spacer" />
          {streak > 1 && <span className="small muted num">{streak}일 연속</span>}
        </div>
        <div className="vocab-week" aria-label="최근 7일 단어">
          {days.map((d) => (
            <div key={d} className={`vw${isDone(d) ? ' on' : ''}`} title={`${fmtMD(d)} ${isDone(d) ? '했음' : '안 함'}`}>
              <span className="tiny muted num">{fmtMD(d)}</span>
              <i aria-label={isDone(d) ? '했음' : '안 함'} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function SessionList() {
  const { state, today } = useStore();
  const [edit, setEdit] = useState<Session | null>(null);
  const list = state.sessions.filter((s) => s.date >= addDays(today, -6)).sort((a, b) => b.start - a.start).slice(0, 40);
  if (!list.length) return null;
  const hm = (ts: number) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return (
    <section className="section">
      <h2>최근 기록</h2>
      <div className="card flush list">
        {list.map((s) => {
          const min = s.end != null ? Math.round((s.end - s.start) / 60000) : s.minutes;
          return (
            <button key={s.id} className="session-row small" onClick={() => setEdit(s)} aria-label={`${fmtMDW(s.date)} ${SUBJECT_NAME[s.subject]} ${fmtDuration(min)} 기록 수정`}>
              <span className="num muted">{fmtMDW(s.date)}</span>
              <span className="strong"><i className="dot" style={{ background: SUBJECT_COLOR[s.subject] }} />{SUBJECT_NAME[s.subject]}</span>
              <span className="num">{s.end != null ? `${hm(s.start)}–${hm(s.end)}` : '시각 없음'}</span>
              <span className="num">{fmtDuration(min)}</span>
              <span className="muted ellipsis">{s.memo ?? (s.manual ? '직접 입력' : '')}</span>
              <Icon name="edit" />
            </button>
          );
        })}
      </div>
      {edit && <SessionSheet s={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}
