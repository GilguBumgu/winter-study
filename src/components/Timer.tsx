// 공부 타이머(지시서 4-1~4-5, 4-8): 과목 버튼, 15초 이어가기, 자리 비움, 9시간 경고, 탁상모드, 하루 타임라인, 백색소음
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNow, useStore } from '../store';
import { Bar, Icon, Sheet, shortName } from './ui';
import { DICT_MAX_MIN, endAtLastSeen, fmtClock, markDict, pauseTimer, resumeTimer, startTimer, stopTimer, timerElapsedMs, toggleLecture } from '../lib/actions';
import { addDays, fmtDuration, fmtMDW, hmToMin, minToHM, type ISODate } from '../lib/date';
import { currentFocusMs, dayStartMs, maxFocusMs, msOn, sessionEnd, studyDay } from '../lib/studyday';
import { doneSet } from '../lib/planner';
import { deviceId } from '../lib/device';
import { NOISE_LABEL, addSoundFile, listSoundFiles, playFile, removeSoundFile, type FileSound, fetchYtTitle, noiseState, onNoise, parseYtId, playNoise, playYt, saveYtSounds, setNoiseVolume, stopNoise, ytSounds, type NoiseKind } from '../lib/noise';
import { SUBJECTS, SUBJECT_COLOR, SUBJECT_NAME, type AppState, type Session, type SubjectId } from '../types';

const lectureCourses = (state: AppState, subj: SubjectId) =>
  state.courses.filter((c) => c.subject === subj && !c.hidden && !c.skip && !c.upcoming && !c.noLectures && c.totalLectures);

const nextLecture = (state: AppState, cid: string) => {
  const c = state.courses.find((x) => x.id === cid);
  const done = doneSet(state, cid);
  for (let n = 1; n <= (c?.totalLectures ?? 0); n++) if (!done.has(n)) return n;
  return c?.totalLectures ?? 1;
};

/** 공부시간 화면 맨 위: 과목 버튼을 누르면 바로 측정 */
export function TimerPanel() {
  const { state, update, today, toast } = useStore();
  const timer = state.timer;
  const now = useNow(true, 1000);
  const [desk, setDesk] = useState(false);
  const [lec, setLec] = useState<{ courseId: string; lecture: number } | null>(null);
  const [asked, setAsked] = useState<{ courseId: string; lecture: number } | null>(null);
  const elapsed = timerElapsedMs(state, now);
  const todayMs = msOn(state.sessions, today, timer, now);
  const best = maxFocusMs(state.sessions, today, timer, now);
  const focus = currentFocusMs(state.sessions, timer, now);
  const goal = state.settings.dailyTargetHours * 3600_000;
  const subj = timer?.subject ?? null;

  const start = (s: SubjectId) => {
    const opts = lec && state.courses.find((c) => c.id === lec.courseId)?.subject === s ? { ...lec, memo: `${shortName(state.courses.find((c) => c.id === lec.courseId))} ${lec.lecture}강` } : {};
    update((d) => startTimer(d, s, Date.now(), { ...opts, device: deviceId() }));
  };
  const stop = () => {
    const t = state.timer;
    let m = 0;
    update((d) => { m = stopTimer(d); });
    if (t?.courseId && t.lecture) setAsked({ courseId: t.courseId, lecture: t.lecture });
    toast(m >= 1 ? `${SUBJECT_NAME[t!.subject]} ${fmtDuration(m)} 기록했어요.` : '1분이 안 돼서 짧게만 남겼어요.');
  };

  return (
    <section className="card stack timer-panel" style={{ gap: 18 }} aria-label="타이머">
      <div className="subj-row" role="group" aria-label="과목을 누르면 바로 측정 시작">
        {SUBJECTS.map((s) => {
          const on = subj === s.id;
          return (
            <button key={s.id} className={`subj-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => (on && timer?.runningSince ? update((d) => pauseTimer(d)) : start(s.id))}
              style={{ ['--c' as string]: SUBJECT_COLOR[s.id] }}>
              <i aria-hidden />{s.name}
              {on && <span className="num tiny">{timer?.runningSince ? fmtClock(elapsed) : '멈춤'}</span>}
            </button>
          );
        })}
      </div>

      {timer?.autoPaused && (
        <div className="notice" role="status">
          <Icon name="alert" />
          <p className="small">화면을 {Math.round(timer.autoPaused.awayMs / 60000)}분 벗어나서 {minToHM(new Date(timer.autoPaused.at).getHours() * 60 + new Date(timer.autoPaused.at).getMinutes())}에 멈췄어요. 떠나 있던 시간은 빠졌어요.</p>
          <button className="btn small" onClick={() => update((d) => resumeTimer(d))}>다시 시작</button>
        </div>
      )}

      <div className="timer-stats">
        <div>
          <p className="tiny muted">{subj ? `지금 ${SUBJECT_NAME[subj]}` : '지금 과목'}</p>
          <p className="display num timer-big" aria-live="off">{fmtClock(elapsed)}</p>
          <p className="small muted">{timer ? (timer.runningSince ? (timer.memo ? `${timer.memo} 듣는 중` : '기록 중') : '일시정지 · 15초 안에 다시 누르면 집중이 이어져요') : '과목을 누르면 바로 시작돼요'}</p>
        </div>
        <dl className="kv">
          <div><dt>오늘 총</dt><dd className="num">{fmtClock(todayMs)}</dd></div>
          <div><dt>최대 집중</dt><dd className="num">{fmtClock(best)}</dd></div>
          <div><dt>지금 집중</dt><dd className="num">{fmtClock(focus)}</dd></div>
        </dl>
      </div>
      <div>
        <div className="row small" style={{ marginBottom: 6 }}><span className="muted">목표 {state.settings.dailyTargetHours}시간</span><span className="spacer" /><span className="num strong">{Math.round((todayMs / goal) * 100)}%</span></div>
        <Bar value={todayMs / goal} thick label="오늘 목표 대비" />
      </div>

      <LecturePicker subject={subj ?? (lec ? state.courses.find((c) => c.id === lec.courseId)?.subject ?? null : null)} value={timer?.courseId ? { courseId: timer.courseId, lecture: timer.lecture ?? 1 } : lec}
        onChange={(v) => {
          setLec(v);
          if (timer && v) update((d) => { if (d.timer) { d.timer.courseId = v.courseId; d.timer.lecture = v.lecture; d.timer.memo = `${shortName(d.courses.find((c) => c.id === v.courseId))} ${v.lecture}강`; } });
          if (timer && !v) update((d) => { if (d.timer) { delete d.timer.courseId; delete d.timer.lecture; delete d.timer.memo; } });
        }} />

      <div className="row wrap">
        {timer?.runningSince && <button className="btn ghost" onClick={() => update((d) => pauseTimer(d))}><Icon name="pause" />일시정지</button>}
        {timer && !timer.runningSince && <button className="btn ghost" onClick={() => update((d) => resumeTimer(d))}><Icon name="play" />계속</button>}
        {timer && <button className="btn" onClick={stop}><Icon name="stop" />종료</button>}
        <button className="btn quiet" onClick={() => setDesk(true)}><Icon name="desk" />탁상모드</button>
        <NoiseButton />
        <DictButton />
      </div>

      {asked && (
        <div className="notice">
          <p className="small"><span className="strong">{shortName(state.courses.find((c) => c.id === asked.courseId))} {asked.lecture}강</span> 다 들었나요?</p>
          <button className="btn small" onClick={() => { update((d) => { if (!d.progress[asked.courseId]?.done[asked.lecture]) toggleLecture(d, asked.courseId, asked.lecture, today); }); setAsked(null); toast('진도에 체크했어요.'); }}>완료 체크</button>
          <button className="btn small quiet" onClick={() => setAsked(null)}>아직</button>
        </div>
      )}
      {desk && <DeskMode onClose={() => setDesk(false)} />}
    </section>
  );
}

function LecturePicker({ subject, value, onChange }: {
  subject: SubjectId | null; value: { courseId: string; lecture: number } | null; onChange: (v: { courseId: string; lecture: number } | null) => void;
}) {
  const { state } = useStore();
  const list = subject ? lectureCourses(state, subject) : SUBJECTS.flatMap((s) => lectureCourses(state, s.id));
  if (!list.length) return null;
  return (
    <div className="row wrap" style={{ gap: 8 }}>
      <label className="field" style={{ flex: '1 1 220px', minWidth: 0 }}>인강 듣는 중이면 (선택)
        <select className="input" value={value?.courseId ?? ''} onChange={(e) => onChange(e.target.value ? { courseId: e.target.value, lecture: nextLecture(state, e.target.value) } : null)}>
          <option value="">강의 없이 공부</option>
          {list.map((c) => <option key={c.id} value={c.id}>{SUBJECT_NAME[c.subject]} · {c.teacher} {shortName(c)}</option>)}
        </select>
      </label>
      {value && (
        <label className="field" style={{ width: 96 }}>강 번호
          <input className="input num" type="number" inputMode="numeric" min={1} value={value.lecture} onChange={(e) => onChange({ ...value, lecture: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
      )}
      {value && <p className="tiny muted" style={{ flexBasis: '100%' }}>인강을 고르면 다른 앱에서 강의를 봐도 자동 일시정지하지 않아요.</p>}
    </div>
  );
}

function useNoise() {
  const raw = useSyncExternalStore(onNoise, () => JSON.stringify(noiseState()));
  return JSON.parse(raw) as { kind: NoiseKind | null; yt: string | null; file: string | null; volume: number };
}
export function NoiseButton() {
  const { toast } = useStore();
  const n = useNoise();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [, bump] = useState(0);
  const list = ytSounds();
  const [files, setFiles] = useState<FileSound[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const load = () => void listSoundFiles().then(setFiles); load(); return onNoise(load); }, []);
  const playing = n.kind ? NOISE_LABEL[n.kind] : n.file ? (files.find((x) => x.id === n.file)?.name ?? '내 소리') : n.yt ? (list.find((x) => x.id === n.yt)?.title ?? '유튜브 소리') : null;
  const addFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try { const it = await addSoundFile(f); toast('넣었어요. 이 기기에만 저장돼요.'); void playFile(it.id); }
    catch (e) { toast(e instanceof Error ? e.message : '파일을 넣지 못했어요.'); }
    finally { setBusy(false); }
  };
  // 기본으로 넣어 둔 영상 이름을 한 번 받아 오기
  useEffect(() => {
    if (!open) return;
    const unnamed = list.filter((x) => x.title === '유튜브 공부 소리');
    unnamed.forEach((x) => void fetchYtTitle(x.id).then((t) => {
      if (t) { saveYtSounds(ytSounds().map((y) => (y.id === x.id ? { ...y, title: t } : y))); bump((v) => v + 1); }
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const add = async () => {
    const id = parseYtId(link);
    if (!id) { toast('유튜브 주소를 확인해 주세요.'); return; }
    if (list.some((x) => x.id === id)) { playYt(id); setLink(''); return; }
    saveYtSounds([...list, { id, title: '유튜브 소리' }]);
    setLink('');
    playYt(id);
    const t = await fetchYtTitle(id);
    if (t) saveYtSounds(ytSounds().map((y) => (y.id === id ? { ...y, title: t } : y)));
  };
  return (
    <>
      <button className={`btn quiet${playing ? ' active' : ''}`} aria-pressed={!!playing} onClick={() => setOpen(true)}><Icon name="sound" /><span className="clip">{playing ?? '백색소음'}</span></button>
      {open && (
        <Sheet title="백색소음" onClose={() => setOpen(false)}>
          <div className="stack" style={{ gap: 18 }}>
            <div className="stack" style={{ gap: 8 }}>
              <h3 className="small strong">기기에서 만든 소리</h3>
              <div className="row wrap" role="group" aria-label="소리 고르기">
                {(Object.keys(NOISE_LABEL) as NoiseKind[]).map((k) => (
                  <button key={k} className={`btn ${n.kind === k ? '' : 'quiet'}`} aria-pressed={n.kind === k} onClick={() => (n.kind === k ? stopNoise() : playNoise(k))}>{NOISE_LABEL[k]}</button>
                ))}
              </div>
              <label className="field">볼륨
                <input type="range" min={0} max={1} step={0.05} value={n.volume} onChange={(e) => setNoiseVolume(Number(e.target.value))} />
              </label>
              <p className="tiny muted">인터넷이 없어도 나요. 아이패드 무음 스위치가 켜져 있으면 안 들릴 수 있어요.</p>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <h3 className="small strong">내 소리 파일</h3>
              {files.length > 0 && (
                <div className="card flush list">
                  {files.map((x) => (
                    <div key={x.id} className="yt-row">
                      <button className="yt-play" aria-pressed={n.file === x.id} onClick={() => (n.file === x.id ? stopNoise() : void playFile(x.id))}>
                        <Icon name={n.file === x.id ? 'pause' : 'play'} /><span>{x.name}</span><span className="tiny muted num" style={{ marginLeft: 'auto', flex: 'none' }}>{x.size < 1048576 ? `${Math.max(1, Math.round(x.size / 1024))}KB` : `${Math.round(x.size / 1048576)}MB`}</span>
                      </button>
                      <button className="icon-btn" aria-label={`${x.name} 지우기`} onClick={() => void removeSoundFile(x.id)}><Icon name="trash" /></button>
                    </div>
                  ))}
                </div>
              )}
              <label className={`btn quiet file-btn${busy ? ' disabled' : ''}`}>
                <Icon name="plus" />{busy ? '넣는 중…' : 'mp3·m4a·mp4 파일 넣기'}
                <input type="file" accept="audio/*,video/mp4,.mp3,.m4a,.mp4,.aac,.wav" disabled={busy} onChange={(e) => { void addFile(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <p className="tiny muted">이 기기 안에만 저장돼서 인터넷 없이도 나고, 다른 기기로는 넘어가지 않아요. 볼륨 막대가 적용돼요.</p>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <h3 className="small strong">유튜브</h3>
              <div className="card flush list">
                {list.map((x) => (
                  <div key={x.id} className="yt-row">
                    <button className="yt-play" aria-pressed={n.yt === x.id} onClick={() => (n.yt === x.id ? stopNoise() : playYt(x.id))}>
                      <Icon name={n.yt === x.id ? 'pause' : 'play'} /><span>{x.title}</span>
                    </button>
                    <button className="icon-btn" aria-label={`${x.title} 목록에서 빼기`} onClick={() => { if (n.yt === x.id) stopNoise(); saveYtSounds(list.filter((y) => y.id !== x.id)); bump((v) => v + 1); }}><Icon name="trash" /></button>
                  </div>
                ))}
                {list.length === 0 && <p className="muted small" style={{ padding: '14px 20px' }}>저장한 영상이 없어요.</p>}
              </div>
              <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void add(); }}>
                <input className="input" style={{ flex: 1, minWidth: 0 }} value={link} onChange={(e) => setLink(e.target.value)} placeholder="유튜브 링크 붙여 넣기" aria-label="유튜브 링크" inputMode="url" />
                <button className="btn" type="submit"><Icon name="plus" />추가</button>
              </form>
              <p className="tiny muted">유튜브 소리는 인터넷이 필요하고, 화면 아래 작은 플레이어로 재생돼요. 볼륨은 플레이어와 기기 버튼으로 맞춰 주세요. 소리가 안 나면 플레이어의 재생 버튼을 한 번 눌러 주세요.</p>
            </div>
            {playing && <button className="btn quiet" onClick={() => stopNoise()}>끄기</button>}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** 유튜브 소리 미니 플레이어: 화면을 옮겨도 계속 재생되도록 앱 바닥에 한 번만 둔다 */
export function YtDock() {
  const n = useNoise();
  // 플레이어가 있는 동안엔 본문·토스트를 그 높이만큼 올려서 가리지 않게
  useEffect(() => {
    document.body.classList.toggle('has-yt', !!n.yt);
    return () => document.body.classList.remove('has-yt');
  }, [n.yt]);
  if (!n.yt) return null;
  const title = ytSounds().find((x) => x.id === n.yt)?.title ?? '유튜브 소리';
  const src = `https://www.youtube-nocookie.com/embed/${n.yt}?autoplay=1&loop=1&playlist=${n.yt}&playsinline=1&rel=0`;
  return (
    <div className="yt-dock" role="region" aria-label="유튜브 소리 플레이어">
      <iframe key={n.yt} src={src} title={title} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      <div className="yt-dock-info">
        <span className="tiny muted">유튜브 소리</span>
        <span className="small clip2">{title}</span>
      </div>
      <button className="icon-btn" aria-label="유튜브 소리 끄기" onClick={() => stopNoise()}><Icon name="close" /></button>
    </div>
  );
}

/** 탁상모드: 큰 시계만. 탭 = 일시정지/재개, 길게 누르기 = 종료. 11초마다 위치를 조금씩 옮겨 번인 방지 */
export function DeskMode({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore();
  const now = useNow(true, 1000);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const press = useRef<number | undefined>(undefined);
  const long = useRef(false);
  const t = state.timer;
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const el = document.documentElement;
    el.requestFullscreen?.().catch(() => { /* 아이폰 사파리는 전체화면 미지원: 그냥 화면 가득 */ });
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const getLock = () => nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => { /* 미지원 */ });
    void getLock();
    const vis = () => { if (document.visibilityState === 'visible') void getLock(); };
    document.addEventListener('visibilitychange', vis);
    const mv = window.setInterval(() => setOff({ x: Math.round((Math.random() - 0.5) * 48), y: Math.round((Math.random() - 0.5) * 48) }), 11_000);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => {
      window.clearInterval(mv);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('keydown', key);
      void lock?.release().catch(() => {});
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    };
  }, [onClose]);
  const down = () => { long.current = false; press.current = window.setTimeout(() => { long.current = true; onClose(); }, 700); };
  const up = () => {
    window.clearTimeout(press.current);
    if (long.current || !t) return;
    update((d) => (d.timer?.runningSince ? pauseTimer(d) : resumeTimer(d)));
  };
  return (
    <div className="desk" role="dialog" aria-modal="true" aria-label="탁상모드. 탭하면 일시정지·재개, 길게 누르면 종료"
      onPointerDown={down} onPointerUp={up} onPointerCancel={() => window.clearTimeout(press.current)} onContextMenu={(e) => e.preventDefault()}>
      <div className="desk-inner" style={{ transform: `translate(${off.x}px, ${off.y}px)` }}>
        <p className="desk-subj">{t ? `${SUBJECT_NAME[t.subject]}${t.memo ? ` · ${t.memo}` : ''}` : '타이머가 꺼져 있어요'}</p>
        <p className="desk-clock num">{fmtClock(timerElapsedMs(state, now))}</p>
        <p className="desk-hint">{t?.runningSince ? '탭하면 일시정지 · 길게 누르면 나가기' : t ? '일시정지됨 · 탭하면 계속' : '길게 누르면 나가기'}</p>
      </div>
    </div>
  );
}

/** 한 구간이 9시간을 넘으면: 잠드셨나요? */
export function LongSessionGuard() {
  const { state, update, toast } = useStore();
  const now = useNow(!!state.timer?.runningSince, 30_000);
  const t = state.timer;
  if (!t?.runningSince || (t.device && t.device !== deviceId())) return null;
  if (now - t.runningSince < state.settings.longSessionWarnHours * 3600_000 || t.warnDismissed === t.runningSince) return null;
  const seen = t.lastSeen ?? t.runningSince;
  return (
    <Sheet title="타이머 켜 두고 잠드셨나요?" onClose={() => update((d) => { if (d.timer) d.timer.warnDismissed = d.timer.runningSince ?? undefined; })}>
      <div className="stack" style={{ gap: 16 }}>
        <p>{SUBJECT_NAME[t.subject]} 타이머가 {Math.floor((now - t.runningSince) / 3600_000)}시간 넘게 쉬지 않고 돌았어요. 마지막으로 화면을 본 건 {minToHM(new Date(seen).getHours() * 60 + new Date(seen).getMinutes())}이에요.</p>
        <div className="row wrap">
          <button className="btn" onClick={() => { update((d) => { endAtLastSeen(d); }); toast(`${minToHM(new Date(seen).getHours() * 60 + new Date(seen).getMinutes())}까지만 기록하고 끝냈어요.`); }}>네, 그때 끝낼게요</button>
          <button className="btn quiet" onClick={() => update((d) => { if (d.timer) d.timer.warnDismissed = d.timer.runningSince ?? undefined; })}>아니요, 계속 공부 중</button>
        </div>
      </div>
    </Sheet>
  );
}

/** 하루 타임라인(새벽 5시 ~ 다음 날 5시). 막대를 누르면 메모·강 번호·수정 */
export function DayTimeline({ day }: { day: ISODate }) {
  const { state } = useStore();
  const now = useNow(!!state.timer?.runningSince, 30_000);
  const [edit, setEdit] = useState<Session | null>(null);
  const a = dayStartMs(day), b = dayStartMs(addDays(day, 1));
  const live: Session | null = state.timer?.runningSince && state.timer.runningSince < b
    ? { id: 'live', subject: state.timer.subject, date: day, start: state.timer.runningSince, end: now, minutes: 0, memo: state.timer.memo } : null;
  const segs = useMemo(() => [...state.sessions, ...(live ? [live] : [])]
    .filter((s) => s.end != null || s.manual)
    .map((s) => {
      const st = s.end != null ? s.start : s.start;
      const en = s.end != null ? s.end : sessionEnd(s);
      return { s, x: Math.max(st, a), y: Math.min(en, b) };
    })
    .filter((g) => g.y > g.x && (g.s.end != null || g.s.date === day)), [state.sessions, live?.end, a, b, day]);
  const untimed = state.sessions.filter((s) => s.end == null && s.date === day && !segs.some((g) => g.s.id === s.id));
  const H = 24 * 60;
  const px = 0.75;
  const first = segs.length ? Math.min(...segs.map((g) => g.x)) : a + 8 * 3600_000;
  const last = segs.length ? Math.max(...segs.map((g) => g.y)) : a + 18 * 3600_000;
  // 기록이 있는 구간 앞뒤 1시간만 보여 줘서 화면을 덜 쓰게
  const top = Math.max(0, Math.floor((first - a) / 3600_000) - 1) * 60;
  const bottom = Math.min(H, Math.ceil((last - a) / 3600_000) + 1) * 60;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="dtl" style={{ height: (bottom - top) * px }}>
        {Array.from({ length: (bottom - top) / 60 + 1 }, (_, i) => top + i * 60).filter((m) => m < bottom).map((m) => (
          <div key={m} className="dtl-hour" style={{ top: (m - top) * px }}><span className="num">{minToHM(m + 5 * 60)}</span></div>
        ))}
        {segs.map(({ s, x, y }) => {
          const t0 = (x - a) / 60000, t1 = (y - a) / 60000;
          const h = Math.max(4, (t1 - t0) * px);
          return (
            <button key={s.id} className={`dtl-bar${s.id === 'live' ? ' live' : ''}`} style={{ top: (t0 - top) * px, height: h, ['--c' as string]: SUBJECT_COLOR[s.subject] }}
              onClick={() => s.id !== 'live' && setEdit(s)} aria-label={`${SUBJECT_NAME[s.subject]} ${minToHM(t0 + 300)}–${minToHM(t1 + 300)}${s.memo ? ` ${s.memo}` : ''}${s.id === 'live' ? ' 기록 중' : ' 수정'}`}>
              {h >= 18 && <span>{SUBJECT_NAME[s.subject]}{s.memo ? ` · ${s.memo}` : ''}{h >= 34 ? ` · ${fmtDuration((t1 - t0))}` : ''}</span>}
            </button>
          );
        })}
      </div>
      {untimed.length > 0 && <p className="tiny muted">시각 없이 직접 입력: {untimed.map((s) => `${SUBJECT_NAME[s.subject]} ${fmtDuration(s.minutes)}`).join(', ')}</p>}
      {!segs.length && !untimed.length && <p className="small muted">{fmtMDW(day)} 기록이 아직 없어요.</p>}
      {edit && <SessionSheet s={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

const hmOf = (ts: number) => { const d = new Date(ts); return minToHM(d.getHours() * 60 + d.getMinutes()); };
/** 공부일 d의 'HH:MM' → 시각(5시 전이면 다음 날 새벽) */
export function tsOn(d: ISODate, hm: string): number {
  const m = hmToMin(hm);
  return dayStartMs(d) + ((m - 300 + 1440) % 1440) * 60000;
}

export function SessionSheet({ s, onClose }: { s: Session; onClose: () => void }) {
  const { update, toast } = useStore();
  const timed = s.end != null;
  const [subject, setSubject] = useState(s.subject);
  const [from, setFrom] = useState(hmOf(s.start));
  const [to, setTo] = useState(timed ? hmOf(s.end!) : '');
  const [mins, setMins] = useState(String(s.minutes));
  const [memo, setMemo] = useState(s.memo ?? '');
  const day = s.date;
  const save = () => {
    update((d) => {
      const x = d.sessions.find((y) => y.id === s.id);
      if (!x) return;
      x.subject = subject; x.memo = memo || undefined;
      if (timed) {
        const st = tsOn(day, from); let en = tsOn(day, to);
        if (en <= st) en += 86400_000;
        x.start = st; x.end = en; x.minutes = Math.round((en - st) / 60000); x.date = studyDay(st);
      } else x.minutes = Math.max(1, Number(mins) || 0);
    });
    toast('기록을 고쳤어요.'); onClose();
  };
  return (
    <Sheet title="공부 기록 수정" onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <label className="field">과목
          <select className="input" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)}>
            {SUBJECTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {timed ? (
          <div className="row" style={{ gap: 8 }}>
            <label className="field" style={{ flex: 1, minWidth: 0 }}>시작<input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field" style={{ flex: 1, minWidth: 0 }}>끝<input className="input" type="time" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        ) : (
          <label className="field">분<input className="input num" type="number" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        )}
        <label className="field">메모 · 강 번호<input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 킥오프 12강" /></label>
        <div className="row wrap">
          <button className="btn" onClick={save}>저장</button>
          <button className="btn quiet" onClick={() => { if (confirm('이 기록을 지울까요?')) { update((d) => { d.sessions = d.sessions.filter((x) => x.id !== s.id); }); toast('지웠어요.'); onClose(); } }}><Icon name="trash" />삭제</button>
        </div>
      </div>
    </Sheet>
  );
}

/** 공부시간 직접 입력(시작 시각을 넣으면 타임라인에도 그려짐) */
export function ManualEntry({ onDone }: { onDone?: () => void }) {
  const { update, today, toast } = useStore();
  const [subject, setSubject] = useState<SubjectId>('math');
  const [date, setDate] = useState<ISODate>(today);
  const [from, setFrom] = useState('');
  const [h, setH] = useState('');
  const [m, setM] = useState('');
  const [memo, setMemo] = useState('');
  const add = () => {
    const minutes = (Number(h) || 0) * 60 + (Number(m) || 0);
    if (minutes <= 0 || minutes > 16 * 60) { toast('시간을 0분보다 크고 16시간 이하로 입력해 주세요.'); return; }
    update((d) => {
      if (from) {
        const st = tsOn(date, from);
        d.sessions.push({ id: `m${Date.now()}`, subject, date, start: st, end: st + minutes * 60000, minutes, manual: true, memo: memo || undefined });
      } else d.sessions.push({ id: `m${Date.now()}`, subject, date, start: Date.now(), minutes, manual: true, memo: memo || undefined });
    });
    setH(''); setM(''); setMemo('');
    toast(`${SUBJECT_NAME[subject]} ${fmtDuration(minutes)} 추가했어요.`);
    onDone?.();
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="form-grid">
        <label className="field">과목
          <select className="input" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)}>
            {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">날짜<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">시작 시각 (선택)<input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 1, minWidth: 0 }}>시간<input className="input num" type="number" inputMode="numeric" min={0} value={h} onChange={(e) => setH(e.target.value)} placeholder="0" /></label>
          <label className="field" style={{ flex: 1, minWidth: 0 }}>분<input className="input num" type="number" inputMode="numeric" min={0} max={59} value={m} onChange={(e) => setM(e.target.value)} placeholder="0" /></label>
        </div>
      </div>
      <label className="field">메모 (선택)<input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 킥오프 대수 워크북" /></label>
      <div className="row"><button className="btn" onClick={add}><Icon name="plus" />추가</button></div>
    </div>
  );
}

/** 네이버 영어사전 열기. 영어 타이머(또는 타이머 없음)면 영어 타이머를 켜고, 다녀오는 시간을 공부로 인정 */
export function DictButton({ dark = false }: { dark?: boolean }) {
  const { state, update, toast } = useStore();
  const t = state.timer;
  const other = !!t?.runningSince && t.subject !== 'eng';
  return (
    <a className={`btn ${dark ? 'on-dark-ghost' : 'quiet'}`} href="https://en.dict.naver.com/" target="_blank" rel="noopener noreferrer"
      title={other ? '영어 타이머일 때만 공부시간으로 인정돼요' : `다녀오는 시간도 영어 공부로 인정(한 번에 ${DICT_MAX_MIN}분까지)`}
      onClick={() => {
        if (other) { toast(`지금은 ${SUBJECT_NAME[t!.subject]} 타이머라 사전 시간은 따로 안 세요.`); return; }
        update((d) => {
          if (!d.timer) startTimer(d, 'eng', Date.now(), { device: deviceId() });
          else if (!d.timer.runningSince) resumeTimer(d);
          markDict(d, Date.now());
        });
      }}>
      <Icon name="book" />영어사전
    </a>
  );
}

/** 오늘 화면 영어 단어 칸: 단어 외우기 타이머. 단어 앱으로 나가 있어도 멈추지 않는다 */
export function WordsTimerButton() {
  const { state, update } = useStore();
  const t = state.timer;
  const on = !!t?.words && t.subject === 'eng';
  const running = on && !!t?.runningSince;
  const start = () => update((d) => {
    const now = Date.now();
    if (d.timer && (d.timer.subject !== 'eng' || !d.timer.words)) stopTimer(d, now);
    if (!d.timer) startTimer(d, 'eng', now, { device: deviceId(), memo: '단어 외우기', words: true });
    else if (!d.timer.runningSince) resumeTimer(d);
  });
  return (
    <div className="row wrap" style={{ gap: 10, marginTop: 10 }}>
      {running ? (
        <>
          <button className="btn quiet" onClick={() => update((d) => pauseTimer(d))}><Icon name="pause" />단어 타이머 멈춤</button>
          <button className="btn quiet" onClick={() => update((d) => stopTimer(d, Date.now()))}><Icon name="stop" />끝내기</button>
          <span className="tiny muted">단어 외우는 중 · 다른 앱으로 나가도 안 멈춰요</span>
        </>
      ) : (
        <>
          <button className="btn quiet" onClick={start}><Icon name="play" />{on ? '단어 타이머 이어서' : '단어 외우기 타이머'}</button>
          <span className="tiny muted">켜 두면 단어 앱으로 나가 있어도 영어 공부시간으로 계속 세요</span>
        </>
      )}
    </div>
  );
}
