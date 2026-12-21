import { useMemo } from 'react';
import { useStore } from '../store';
import { Bar, pct, shortName, signed } from '../components/ui';
import { courseStat, examReadiness, streak, subjectProgress, weeklyRate } from '../lib/stats';
import { baselineCounter, isPlannable } from '../lib/planner';
import { diffDays, fmtMD } from '../lib/date';
import { EXAM_RANGE_0324, PERIOD } from '../data/seed';
import { SUBJECTS } from '../types';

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
