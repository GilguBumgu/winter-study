import { useMemo } from 'react';
import { ReviewHistory } from '../components/Wrapup';
import { useStore } from '../store';
import { GradesSection } from '../components/Grades';
import { JungsiSection, SusiSection } from '../components/Admission';
import { Bar, pct, shortName, signed } from '../components/ui';
import { courseStat, examReadiness, streak, subjectProgress, weeklyRate } from '../lib/stats';
import { baselineCounter, isPlannable } from '../lib/planner';
import { diffDays, fmtMD } from '../lib/date';
import { EXAM_RANGE_0324, PERIOD } from '../data/seed';
import { SUBJECTS } from '../types';
import { msOn } from '../lib/studyday';
import { addDays, eachDay, fmtMDW, mondayOf, type ISODate } from '../lib/date';
import { buildDay } from '../lib/day';
import { useNow } from '../store';

export default function Achievement() {
  const { state, today } = useStore();
  const counter = useMemo(() => baselineCounter(state.baseline, state.baselineInitial), [state.baseline]);
  const exam = examReadiness(state);
  const wk = weeklyRate(state, today);
  const st = streak(state, today);
  const stats = state.courses.filter((c) => isPlannable(c) && !c.optional).map((c) => courseStat(state, c, today, counter));
  const left = diffDays(today, PERIOD.examDay);

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>성취도</h1>
          <p>처음 세운 주간 목표와 비교해 얼마나 앞서거나 뒤처졌는지 봅니다.</p>
        </div>
      </div>

      <section className="card" aria-label="3월 학평 범위 준비율" style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', alignItems: 'end' }}>
        <div>
          <p className="muted small">3/24 학평 범위 준비율 · D-{left}</p>
          <p className="display num" style={{ fontSize: 'clamp(64px, 10vw, 96px)', lineHeight: 1, marginTop: 8, color: 'var(--blue)' }}>
            {Math.round(exam.pct * 100)}<span style={{ fontSize: '0.4em' }}>%</span>
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>{exam.done}/{exam.total}강 완료</p>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          {exam.parts.map((p) => (
            <div key={p.label}>
              <div className="row small"><span>{p.label}</span><span className="spacer" /><span className="num strong">{p.done}/{p.total}</span></div>
              <div style={{ marginTop: 6 }}><Bar value={p.total ? p.done / p.total : 0} label={p.label} /></div>
            </div>
          ))}
          <p className="tiny muted">강 수로 셀 수 있는 수학·통사만 포함. 국어·영어·한국사는 별도로 챙기기.</p>
        </div>
      </section>

      <section className="card" aria-label="이번 주" style={{ padding: 0 }}>
        <div className="kpis">
          <div>
            <p className="muted small">이번 주 달성률 · {fmtMD(wk.mon)}–{fmtMD(wk.sun)}</p>
            <p className="display num" style={{ fontSize: 40, marginTop: 4 }}>{pct(wk.rate)}</p>
            <p className="small muted">{wk.done}/{wk.planned}강</p>
          </div>
          <div>
            <p className="muted small">연속 달성</p>
            <p className="display num" style={{ fontSize: 40, marginTop: 4 }}>{st}<span style={{ fontSize: 20 }}>일</span></p>
            <p className="small muted">그날 계획 강을 그날 다 들은 날</p>
          </div>
        </div>
      </section>

      <GradesSection />
      <SusiSection />
      <JungsiSection />
      <TodaySummary />
      <Grass />
      <ReviewHistory />

      <section className="section">
        <h2>과목별 진도</h2>
        <div className="card stack" style={{ gap: 16 }}>
          {SUBJECTS.map((s) => {
            const p = subjectProgress(state, s.id);
            return (
              <div key={s.id} className="row" style={{ gap: 16 }}>
                <span className="strong" style={{ width: 72, flex: 'none' }}>{s.name}</span>
                {p ? (
                  <>
                    <div style={{ flex: 1 }}><Bar value={p.done / p.total} thick label={`${s.name} 진도`} /></div>
                    <span className="num small" style={{ width: 110, textAlign: 'right' }}>{p.done}/{p.total}강 · {pct(p.done / p.total)}</span>
                  </>
                ) : <span className="small muted">{s.id === 'eng' ? '학원 코칭 · 단어 점수는 공부시간 화면' : '강 수가 정해진 강좌 없음'}</span>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="section">
        <h2>강좌별 계획 대비 실제</h2>
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr><th>강좌</th><th className="r">완료</th><th className="r">어제까지 목표</th><th className="r">차이</th><th className="r">예상 완강</th></tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.course.id}>
                  <td className="small strong">{shortName(s.course)}</td>
                  <td className="r num">{s.done}<span className="muted">/{s.total}</span></td>
                  <td className="r num muted">{s.expected ?? '–'}</td>
                  <td className="r num" style={{ fontWeight: s.diff ? 600 : 400, color: s.diff != null && s.diff > 0 ? 'var(--blue)' : undefined }}>
                    {s.diff == null ? '–' : `${signed(s.diff)}강`}
                    {s.diff != null && s.diff < 0 && <span className="tiny"> 뒤처짐</span>}
                  </td>
                  <td className="r small num">{s.finish === 'done' ? '완강' : s.finish === 'overflow' ? '3/24 이후' : s.finish ? fmtMD(s.finish) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2>3/24 학평 출제 범위</h2>
        <div className="card flush list">
          {EXAM_RANGE_0324.map((r) => (
            <div key={r.subject} className="row small" style={{ padding: '12px 20px', alignItems: 'flex-start' }}>
              <span className="strong" style={{ width: 72, flex: 'none' }}>{r.subject}</span>
              <span className={r.range.includes('확인 필요') ? 'strong' : ''}>{r.range}</span>
            </div>
          ))}
        </div>
        <p className="tiny muted">출처: EBSi 공식 안내 (2026-12-21 기준)</p>
      </section>
    </div>
  );
}

function TodaySummary() {
  const { state, today } = useStore();
  const now = useNow(!!state.timer?.runningSince, 30_000);
  const ms = msOn(state.sessions, today, state.timer, now);
  const goal = state.settings.dailyTargetHours * 3600_000;
  const blocks = buildDay(state, today).filter((b) => b.kind !== 'meal' && b.kind !== 'event');
  const doneBlocks = blocks.filter((b) => b.lectures.length ? b.lectures.every((it) => state.progress[it.courseId]?.done[it.n] || state.progress[it.courseId]?.skip?.[it.n]) : state.blockDone[today]?.[b.key]).length;
  return (
    <section className="section" aria-label="오늘">
      <h2>오늘</h2>
      <div className="card kv-row">
        <div>
          <p className="small muted">목표 시간 달성</p>
          <p className="display num" style={{ fontSize: 30 }}>{Math.round((ms / goal) * 100)}%</p>
          <p className="small muted num">{Math.floor(ms / 3600_000)}시간 {Math.floor((ms % 3600_000) / 60000)}분 / {state.settings.dailyTargetHours}시간</p>
        </div>
        <div>
          <p className="small muted">계획 항목 완료</p>
          <p className="display num" style={{ fontSize: 30 }}>{blocks.length ? Math.round((doneBlocks / blocks.length) * 100) : 0}%</p>
          <p className="small muted num">{doneBlocks}/{blocks.length}개</p>
        </div>
      </div>
    </section>
  );
}

const LEVELS = [0, 3, 6, 10];
const levelOf = (h: number) => (h <= 0 ? 0 : h < LEVELS[1] ? 1 : h < LEVELS[2] ? 2 : h < LEVELS[3] ? 3 : 4);

/** 잔디 달력: 하루 공부 시간이 많을수록 진하게(0 / ~3 / ~6 / ~10 / 10시간 이상) */
function Grass() {
  const { state, today } = useStore();
  const now = useNow(!!state.timer?.runningSince, 60_000);
  const start = mondayOf(PERIOD.start);
  const end = addDays(mondayOf(PERIOD.examDay), 6);
  const days = [...eachDay(start, end)];
  const weeks: ISODate[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const hours = (d: ISODate) => msOn(state.sessions, d, d === today ? state.timer : null, now) / 3600_000;
  return (
    <section className="section" aria-label="잔디 달력">
      <div className="section-head"><h2>잔디</h2><span className="small muted">12/21 – 3/24</span></div>
      <div className="card stack" style={{ gap: 12 }}>
        <div className="grass" role="grid" aria-label="날짜별 공부 시간">
          <div className="grass-days" aria-hidden><span>월</span><span /><span>수</span><span /><span>금</span><span /><span>일</span></div>
          {weeks.map((w) => (
            <div key={w[0]} className="grass-col" role="row">
              {w.map((d) => {
                const h = d <= today ? hours(d) : 0;
                const lv = levelOf(h);
                return <span key={d} role="gridcell" className={`g g${lv}${d === today ? ' today' : ''}${d > today ? ' future' : ''}`}
                  title={`${fmtMDW(d)} ${h.toFixed(1)}시간`} aria-label={`${fmtMDW(d)} ${Math.floor(h)}시간 ${Math.round((h % 1) * 60)}분`} />;
              })}
            </div>
          ))}
        </div>
        <div className="cal-legend" aria-hidden>
          <span>적음</span>
          {[0, 1, 2, 3, 4].map((l) => <span key={l}><i className={`g g${l}`} style={{ display: 'inline-block', width: 14, height: 14 }} /></span>)}
          <span>많음 (0 · ~3 · ~6 · ~10 · 10시간+)</span>
        </div>
      </div>
    </section>
  );
}
