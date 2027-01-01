import { useMemo, useState } from 'react';
import { useNow, useStore } from '../store';
import { buildDay, groupByCourse, type DayBlock } from '../lib/day';
import { DAY_TYPE_LABEL, dayType, isListDay } from '../lib/schedule';
import { diffDays, fmtLong, fmtMD, fmtMDW, minToHM, type ISODate } from '../lib/date';
import { EXAMS, PERIOD } from '../data/seed';
import { overdueItems } from '../lib/planner';
import { fmtClock, setBlockDone, setLectures, startTimer, stopTimer, pauseTimer, resumeTimer, timerAnchor, timerElapsedMs, toggleLecture } from '../lib/actions';
import { Check, Icon, Sheet, fmtUnits, shortName, unitName } from '../components/ui';
import { SUBJECT_NAME, type AppState, type SubjectId } from '../types';
import { msOn, dayStartMs, sessionMsOn } from '../lib/studyday';
import { TodoSection, NewsSection } from '../components/Todos';
import { DictButton, ManualEntry, WordsTimerButton } from '../components/Timer';
import { deviceId } from '../lib/device';
import { AcademyHomework, AcademyWords, WordMasterBlock } from '../components/Academy';
import { SleepCard } from '../components/Sleep';
import { WrapupSection } from '../components/Wrapup';

/** 공부 사이트 바로가기. 앱 안에 끼워 넣으면 아이패드에서 로그인이 유지되지 않을 수 있어 새 창으로 연다 */
const QUICK_LINKS = [
  { name: 'J&B 사이언스 퀘스트', desc: '통합과학 개념 퀴즈 · OX와 빈칸', url: 'https://jnb-science-quest.vercel.app/' },
  { name: 'VIC SPHERE', desc: '김승리 국어', url: 'https://vicsphere.ai/' },
];

export default function Today({ go }: { go: (r: string) => void }) {
  const { state, update, today } = useStore();
  const now = useNow(true, 1000, timerAnchor(state));
  const blocks = useMemo(() => buildDay(state, today), [state, today]);
  // 학원 과제는 영어 숙제 → 영어 코칭 블록에 표시. 둘 다 없는 날은 시간표 아래 따로(단어 블록에는 단어만)
  const hwHost = (blocks.find((b) => b.key.startsWith('enghw')) ?? blocks.find((b) => b.kind === 'coach'))?.key;
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const list = isListDay(today); // 일요일·휴일은 시각 없이 체크만
  const current = blocks.find((b) => b.kind !== 'meal' && (!list || b.kind === 'coach' || b.kind === 'event') && nowMin >= b.start && nowMin < b.end);
  const overdue = useMemo(() => overdueItems(state, today), [state, today]);
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const [manual, setManual] = useState(false);

  const nextExam = EXAMS.find((e) => e.date >= today);
  const dday = (d: ISODate) => { const n = diffDays(today, d); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };
  const keyExams = EXAMS.filter((e) => e.key);
  const extra = nextExam && !nextExam.key ? nextExam : null;

  const ending = state.courses.filter((c) => !c.hidden && !c.skip && c.endDate && diffDays(today, c.endDate) >= 0 && diffDays(today, c.endDate) <= 7);

  const blockSubject = (b: DayBlock): SubjectId | null => b.subject ?? (b.lectures[0] ? byId.get(b.lectures[0].courseId)?.subject ?? null : null);
  const isBlockDone = (b: DayBlock) => {
    if (b.lectures.length) return b.lectures.every((it) => state.progress[it.courseId]?.done[it.n] || state.progress[it.courseId]?.skip?.[it.n]);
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
  const studied = Math.round(msOn(state.sessions, today, timer, now) / 60000);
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
                <p className="muted small">{SUBJECT_NAME[timer.subject]}{timer.memo ? ` · ${timer.memo}` : ''} {timer.runningSince ? '공부 중' : timer.autoPaused ? '· 화면을 벗어나 자동 일시정지' : '· 일시정지'}</p>
                <p className="display num" style={{ fontSize: 34, marginTop: 2 }}>{fmtClock(elapsed)}</p>
              </>
            ) : current ? (
              <>
                <p className="muted small">지금 · {minToHM(current.start)}–{minToHM(current.end)}</p>
                <p className="strong" style={{ fontSize: 20, marginTop: 2 }}>
                  {current.label}{current.lectures.length ? ` · ${groupByCourse(current.lectures).map((g) => `${shortName(byId.get(g.courseId))} ${fmtUnits(byId.get(g.courseId), g.ns)}`).join(', ')}` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="muted small">오늘 공부</p>
                <p className="strong" style={{ fontSize: 20, marginTop: 2 }}>{Math.floor(studied / 60)}시간 {studied % 60}분 / 목표 {state.settings.dailyTargetHours}시간</p>
              </>
            )}
          </div>
          <div className="row wrap">
            {timer ? (
              <>
                {timer.runningSince
                  ? <button className="btn on-dark-ghost" onClick={() => update((d) => pauseTimer(d))}><Icon name="pause" />일시정지</button>
                  : <button className="btn on-dark-ghost" onClick={() => update((d) => resumeTimer(d))}><Icon name="play" />계속</button>}
                <button className="btn" onClick={() => update((d) => { stopTimer(d); })}><Icon name="stop" />종료</button>
                {timer.subject === 'eng' && <DictButton dark />}
              </>
            ) : (
              <button
                className="btn"
                onClick={() => {
                  const s = (current && blockSubject(current)) || 'math';
                  update((d) => startTimer(d, s, Date.now(), { device: deviceId() }));
                }}
              >
                <Icon name="play" />{current && blockSubject(current) ? `${SUBJECT_NAME[blockSubject(current)!]} 타이머 시작` : '타이머 시작'}
              </button>
            )}
            {!timer && current && blockSubject(current) === 'eng' && <DictButton dark />}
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
                  {groupByCourse(overdue).map((g) => `${shortName(byId.get(g.courseId))} ${fmtUnits(byId.get(g.courseId), g.ns)}`).join(' · ')}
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

      <NewsSection />

      <TodoSection />

      <section className="section" aria-label={list ? '오늘 체크리스트' : '오늘 시간표'}>
        <div className="section-head">
          <h2>{list ? '오늘 체크리스트' : '오늘 시간표'}</h2>
          <div className="row" style={{ gap: 16 }}>
            <button className="link-btn" onClick={() => setManual(true)}>공부시간 직접 입력</button>
            {!list && <button className="link-btn" onClick={() => go('plan?view=day')}>시간 옮기기</button>}
          </div>
        </div>
        {blocks.length > 0 && !list && <SleepCard />}
        {manual && <Sheet title="공부시간 직접 입력" onClose={() => setManual(false)}><ManualEntry onDone={() => setManual(false)} /></Sheet>}
        {blocks.length === 0 ? (
          <div className="card"><p className="muted">{today < PERIOD.start ? '12/30(수) 계획 시작' : `${fmtMDW(today)} · 계획 기간(12/30–3/24) 밖`}</p></div>
        ) : (
          <div className={`card flush list${list ? ' checklist' : ''}`}>
            {blocks.map((b) => {
              const isNow = current?.key === b.key;
              const done = isBlockDone(b);
              if (b.kind === 'meal' || b.kind === 'event') {
                return (
                  <div key={b.key} className={`blk meal small${b.kind === 'event' ? ' event' : ' muted'}`}>
                    <span className="blk-time num">{b.end - b.start >= 1440 ? '종일' : `${minToHM(b.start)}–${minToHM(b.end)}`}</span>
                    <span className="blk-body">{b.kind === 'event' ? <><span className="strong">{b.label}</span><span className="muted"> · {b.sub}</span></> : b.label}</span>
                  </div>
                );
              }
              const subj = blockSubject(b);
              return (
                <div key={b.key} className={`blk${isNow ? ' now' : ''}`}>
                  <div className="blk-time num small">
                    {(!list || b.kind === 'coach') && <span>{minToHM(b.start)}–{minToHM(b.end)}</span>}
                    {b.period && <span className="tiny">{b.period}</span>}
                    {isNow && <span className="tiny strong">지금</span>}
                  </div>
                  <div className="blk-body">
                    <p className="strong" style={{ opacity: done ? 0.5 : 1, transition: 'opacity 220ms' }}>
                      {b.label}
                      {b.sub && <span className="muted small" style={{ fontWeight: 400 }}> · {b.sub}</span>}
                    </p>
                    {(() => {
                      const ms = blockActualMs(state, today, b, now);
                      return ms >= 60000 ? <p className="tiny muted num" style={{ marginTop: 2 }}>실제 {Math.round(ms / 60000)}분 기록</p> : null;
                    })()}
                    {b.lectures.length > 0 ? (
                      <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                        {b.lectures.map((it) => {
                          const on = !!state.progress[it.courseId]?.done[it.n];
                          return (
                            <button key={`${it.courseId}-${it.n}`} className="lec" aria-pressed={on} onClick={() => update((d) => toggleLecture(d, it.courseId, it.n, today))}>
                              <span className="muted tiny">{shortName(byId.get(it.courseId))}</span>{unitName(byId.get(it.courseId), it.n)}{state.progress[it.courseId]?.prob?.[it.n] && <span className="muted tiny">문풀</span>}
                            </button>
                          );
                        })}
                      </div>
                    ) : b.fallback ? <p className="small muted" style={{ marginTop: 2 }}>{b.fallback}</p> : null}
                    {b.key === 'vocab' && <AcademyWords />}
                    {b.key === 'vocab' && <WordMasterBlock />}
                    {b.key === 'vocab' && <WordsTimerButton />}
                    {b.key === hwHost && <AcademyHomework />}
                  </div>
                  <div className="blk-actions">
                    {isNow && subj && (
                      <button
                        className={`icon-btn${timer?.subject === subj && timer.runningSince ? ' on' : ''}`}
                        aria-label={`${SUBJECT_NAME[subj]} 타이머 시작`}
                        onClick={() => update((d) => startTimer(d, subj, Date.now(), { device: deviceId() }))}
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

      {!hwHost && blocks.length > 0 && <AcademyHomework standalone />}

      <section className="section" aria-label="바로가기">
        <div className="section-head"><h2>바로가기</h2></div>
        <div className="card flush list">
          {QUICK_LINKS.map((l) => (
            <a key={l.url} className="quick-link" href={l.url} target="_blank" rel="noreferrer">
              <span className="strong">{l.name}</span>
              <span className="small muted">{l.desc}</span>
            </a>
          ))}
        </div>
      </section>

      <WrapupSection />
    </div>
  );
}

/** 계획 블록에 자동 연결: 블록 시간대에 같은 과목으로 잰 시간 */
function blockActualMs(state: AppState, day: ISODate, b: DayBlock, now: number): number {
  const subj = b.subject ?? (b.lectures[0] ? state.courses.find((c) => c.id === b.lectures[0].courseId)?.subject : null);
  if (!subj) return 0;
  const base = dayStartMs(day) - 5 * 3600_000;
  const s0 = base + b.start * 60000, s1 = base + b.end * 60000;
  let ms = 0;
  const segs = [...state.sessions];
  if (state.timer?.runningSince) segs.push({ id: 'live', subject: state.timer.subject, date: day, start: state.timer.runningSince, end: now, minutes: 0 });
  for (const s of segs) {
    if (s.subject !== subj || s.end == null || !sessionMsOn(s, day)) continue;
    ms += Math.max(0, Math.min(s.end, s1) - Math.max(s.start, s0));
  }
  return ms;
}
