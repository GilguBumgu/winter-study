import { useMemo, useState } from 'react';
import { useNow, useStore } from '../store';
import { buildDay, groupByCourse, type DayBlock } from '../lib/day';
import { DAY_TYPE_LABEL, dayType } from '../lib/schedule';
import { diffDays, fmtLong, fmtMD, fmtMDW, minToHM, type ISODate } from '../lib/date';
import { EXAMS } from '../data/seed';
import { overdueItems } from '../lib/planner';
import { fmtClock, setBlockDone, setLectures, startTimer, stopTimer, pauseTimer, resumeTimer, timerElapsedMs, toggleLecture } from '../lib/actions';
import { Check, Icon, fmtLectures, shortName } from '../components/ui';
import { SUBJECT_NAME, type AppState, type SubjectId } from '../types';
import { minutesOn } from '../lib/stats';
import { AcademyHomework, AcademyWords } from '../components/Academy';

function mockNumber(state: AppState, today: ISODate): string {
  const n = Object.entries(state.blockDone).filter(([d, v]) => d < today && v.mock).length + 1;
  return n <= 6 ? `J&B 800제 기본 모의고사 ${n}회` : 'J&B 800제 수능 실전 문항';
}

export default function Today({ go }: { go: (r: string) => void }) {
  const { state, update, today } = useStore();
  const now = useNow(true, 1000);
  const blocks = useMemo(() => buildDay(state, today), [state, today]);
  // 학원 과제는 영어 숙제 → 영어 코칭 → 영어 단어 블록 중 그날 있는 첫 블록에 표시
  const hwHost = ['enghw', 'coach', 'vocab'].find((k) => blocks.some((b) => b.key === k));
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const current = blocks.find((b) => b.kind !== 'meal' && nowMin >= b.start && nowMin < b.end);
  const overdue = useMemo(() => overdueItems(state, today), [state, today]);
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const [showAllTodos, setShowAllTodos] = useState(false);

  const nextExam = EXAMS.find((e) => e.date >= today);
  const dday = (d: ISODate) => { const n = diffDays(today, d); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };
  const keyExams = EXAMS.filter((e) => e.key);
  const extra = nextExam && !nextExam.key ? nextExam : null;

  const ending = state.courses.filter((c) => !c.hidden && !c.skip && c.endDate && diffDays(today, c.endDate) >= 0 && diffDays(today, c.endDate) <= 7);
  const todos = state.todos.filter((t) => !t.done).sort((a, b) => (a.due ?? '9') < (b.due ?? '9') ? -1 : 1);
  const shownTodos = showAllTodos ? todos : todos.slice(0, 4);

  const blockSubject = (b: DayBlock): SubjectId | null => b.subject ?? (b.lectures[0] ? byId.get(b.lectures[0].courseId)?.subject ?? null : null);
  const isBlockDone = (b: DayBlock) => {
    if (b.lectures.length) return b.lectures.every((it) => state.progress[it.courseId]?.done[it.n]);
    return !!state.blockDone[today]?.[b.key];
  };
  const toggleBlock = (b: DayBlock) => {
    const on = !isBlockDone(b);
    update((d) => {
      for (const g of groupByCourse(b.lectures)) setLectures(d, g.courseId, g.ns, on, today);
      setBlockDone(d, today, b.key, on);
    });
  };

  const timer = state.timer;
  const elapsed = timerElapsedMs(state, now);
  const studied = minutesOn(state, today) + (timer ? Math.floor(elapsed / 60000) : 0);
  const type = dayType(today);

  return (
    <div className="page fade-in">
      <section className="tile-dark" aria-label="오늘 요약">
        <p className="muted small">{DAY_TYPE_LABEL[type]}</p>
        <h1 style={{ marginTop: 6 }}>{fmtLong(today)}</h1>
        <div className="row wrap" style={{ gap: '8px 28px', marginTop: 20 }}>
          {keyExams.map((e) => (
            <div key={e.date}>
              <div className="display num" style={{ fontSize: 30, lineHeight: 1.1 }}>{dday(e.date)}</div>
              <div className="muted small">{e.name} · {fmtMD(e.date)}</div>
            </div>
          ))}
          {extra && (
            <div>
              <div className="display num" style={{ fontSize: 30, lineHeight: 1.1 }}>{dday(extra.date)}</div>
              <div className="muted small">다음 시험 · {extra.name}</div>
            </div>
          )}
        </div>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.14)', marginTop: 24, paddingTop: 20 }} className="row wrap">
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            {timer ? (
              <>
                <p className="muted small">{SUBJECT_NAME[timer.subject]} 공부 중{timer.runningSince ? '' : ' · 일시정지'}</p>
                <p className="display num" style={{ fontSize: 34, marginTop: 2 }}>{fmtClock(elapsed)}</p>
              </>
            ) : current ? (
              <>
                <p className="muted small">지금 · {minToHM(current.start)}–{minToHM(current.end)}</p>
                <p className="strong" style={{ fontSize: 20, marginTop: 2 }}>
                  {current.label}{current.lectures.length ? ` · ${groupByCourse(current.lectures).map((g) => `${shortName(byId.get(g.courseId))} ${fmtLectures(g.ns)}`).join(', ')}` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="muted small">오늘 공부</p>
                <p className="strong" style={{ fontSize: 20, marginTop: 2 }}>{Math.floor(studied / 60)}시간 {studied % 60}분 / 목표 {state.settings.dailyTargetHours}시간</p>
              </>
            )}
          </div>
          <div className="row">
            {timer ? (
              <>
                {timer.runningSince
                  ? <button className="btn on-dark-ghost" onClick={() => update((d) => pauseTimer(d))}><Icon name="pause" />일시정지</button>
                  : <button className="btn on-dark-ghost" onClick={() => update((d) => resumeTimer(d))}><Icon name="play" />계속</button>}
                <button className="btn" onClick={() => update((d) => { stopTimer(d); })}><Icon name="stop" />종료</button>
              </>
            ) : (
              <button
                className="btn"
                onClick={() => {
                  const s = (current && blockSubject(current)) || 'math';
                  update((d) => startTimer(d, s));
                }}
              >
                <Icon name="play" />{current && blockSubject(current) ? `${SUBJECT_NAME[blockSubject(current)!]} 타이머 시작` : '타이머 시작'}
              </button>
            )}
          </div>
        </div>
      </section>

      {(overdue.length > 0 || ending.length > 0) && (
        <section className="stack" aria-label="알림">
          {overdue.length > 0 && (
            <div className="notice warn">
              <Icon name="alert" />
              <div style={{ flex: 1 }}>
                <p className="strong">밀린 강의 {overdue.length}개</p>
                <p className="small muted">
                  {groupByCourse(overdue).map((g) => `${shortName(byId.get(g.courseId))} ${fmtLectures(g.ns)}`).join(' · ')}
                </p>
              </div>
              <button className="link-btn" onClick={() => go('plan?resched=1')}>재배치</button>
            </div>
          )}
          {ending.map((c) => (
            <div className="notice warn" key={c.id}>
              <Icon name="alert" />
              <div>
                <p className="strong">{c.name} 수강 종료 {fmtMD(c.endDate!)} · {dday(c.endDate!)}</p>
                <p className="small muted">고2 패스로 신청돼 있음. 1/1 이후 고3 패스로 재신청하거나 1599-1010 문의.</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {todos.length > 0 && (
        <section className="section" aria-label="할 일">
          <div className="section-head"><h2>할 일</h2><span className="muted small">{todos.length}개 남음</span></div>
          <div className="card flush list">
            {shownTodos.map((t) => {
              const left = t.due ? diffDays(today, t.due) : null;
              return (
                <div key={t.id} className="row" style={{ padding: '6px 16px 6px 6px', alignItems: 'flex-start' }}>
                  <Check on={t.done} label={`${t.text} 완료`} onToggle={() => update((d) => { const x = d.todos.find((y) => y.id === t.id); if (x) x.done = !x.done; })} />
                  <div style={{ flex: 1, padding: '10px 0', minWidth: 0 }}>
                    <p className="strong">{t.text}</p>
                    <p className="small muted">
                      {t.due && <span className={`num${left != null && left <= 3 ? ' strong' : ''}`} style={{ color: left != null && left <= 3 ? 'var(--ink)' : undefined }}>
                        {fmtMD(t.due)}까지{left != null && left >= 0 ? ` · ${left === 0 ? '오늘' : `${left}일 남음`}` : ' · 지남'}
                      </span>}
                      {t.due && t.detail ? ' — ' : ''}{t.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          {todos.length > 4 && (
            <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setShowAllTodos((v) => !v)}>
              {showAllTodos ? '접기' : `${todos.length - 4}개 더 보기`}
            </button>
          )}
        </section>
      )}

      <section className="section" aria-label="오늘 시간표">
        <div className="section-head">
          <h2>오늘 시간표</h2>
          <button className="link-btn" onClick={() => go('plan?view=day')}>시간 옮기기</button>
        </div>
        {blocks.length === 0 ? (
          <div className="card"><p className="muted">{fmtMDW(today)}은 계획 기간(12/21–3/24) 밖이에요.</p></div>
        ) : (
          <div className="card flush list">
            {blocks.map((b) => {
              const isNow = current?.key === b.key;
              const done = isBlockDone(b);
              if (b.kind === 'meal') {
                return (
                  <div key={b.key} className="blk meal small muted">
                    <span className="blk-time num">{minToHM(b.start)}–{minToHM(b.end)}</span>
                    <span className="blk-body">{b.label}</span>
                  </div>
                );
              }
              const subj = blockSubject(b);
              return (
                <div key={b.key} className={`blk${isNow ? ' now' : ''}`}>
                  <div className="blk-time num small">
                    {minToHM(b.start)}–{minToHM(b.end)}
                    {isNow && <span className="tiny strong">지금</span>}
                  </div>
                  <div className="blk-body">
                    <p className="strong" style={{ opacity: done ? 0.5 : 1, transition: 'opacity 220ms' }}>
                      {b.label}
                      {b.key === 'mock' ? <span className="muted small" style={{ fontWeight: 400 }}> · {mockNumber(state, today)}</span>
                        : b.sub && <span className="muted small" style={{ fontWeight: 400 }}> · {b.sub}</span>}
                    </p>
                    {b.lectures.length > 0 ? (
                      <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                        {b.lectures.map((it) => {
                          const on = !!state.progress[it.courseId]?.done[it.n];
                          return (
                            <button key={`${it.courseId}-${it.n}`} className="lec" aria-pressed={on} onClick={() => update((d) => toggleLecture(d, it.courseId, it.n, today))}>
                              <span className="muted tiny">{shortName(byId.get(it.courseId))}</span>{it.n}강
                            </button>
                          );
                        })}
                      </div>
                    ) : b.fallback ? <p className="small muted" style={{ marginTop: 2 }}>{b.fallback}</p> : null}
                    {b.key === 'vocab' && <VocabInput date={today} />}
                    {b.key === 'vocab' && <AcademyWords />}
                    {b.key === hwHost && <AcademyHomework />}
                  </div>
                  <div className="blk-actions">
                    {isNow && subj && (
                      <button
                        className={`icon-btn${timer?.subject === subj && timer.runningSince ? ' on' : ''}`}
                        aria-label={`${SUBJECT_NAME[subj]} 타이머 시작`}
                        onClick={() => update((d) => startTimer(d, subj))}
                      >
                        <Icon name="play" />
                      </button>
                    )}
                    <Check on={done} label={`${b.label} 완료`} onToggle={() => toggleBlock(b)} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function VocabInput({ date }: { date: ISODate }) {
  const { state, update } = useStore();
  const v = state.vocab[date] ?? { score: null, total: null };
  const set = (k: 'score' | 'total', val: string) =>
    update((d) => { const cur = (d.vocab[date] ??= { score: null, total: null }); cur[k] = val === '' ? null : Math.max(0, Number(val)); });
  return (
    <div className="row" style={{ gap: 8, marginTop: 8 }}>
      <label className="sr-only" htmlFor="vocab-score">단어 시험 맞은 개수</label>
      <input id="vocab-score" className="input narrow num" inputMode="numeric" type="number" placeholder="맞음" value={v.score ?? ''} onChange={(e) => set('score', e.target.value)} />
      <span className="muted">/</span>
      <label className="sr-only" htmlFor="vocab-total">단어 시험 전체 개수</label>
      <input id="vocab-total" className="input narrow num" inputMode="numeric" type="number" placeholder="전체" value={v.total ?? ''} onChange={(e) => set('total', e.target.value)} />
      <span className="small muted">단어 시험</span>
    </div>
  );
}
