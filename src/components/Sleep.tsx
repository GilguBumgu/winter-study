import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { applySleep, durText, previewSleep, rangeBack, rangeOf, undoSleep } from '../lib/sleep';
import { fmtMD, fmtMDW, minToHM } from '../lib/date';
import { Icon, Seg, Sheet, shortName, unitName } from './ui';

const dateText = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtMD(s) : s);

/** 오늘 시간표 위: 잔 시간을 적으면 시간표를 다시 맞춘다 */
export function SleepCard() {
  const { state, update, today, toast } = useStore();
  const [open, setOpen] = useState(false);
  const last = state.sleeps?.filter((l) => l.date === today).at(-1);
  const logs = (state.sleeps ?? []).filter((l) => l.date === today && !l.ev);
  return (
    <div className="card row wrap" style={{ gap: 12 }} role="group" aria-label="잠 기록">
      <div style={{ flex: '1 1 130px', minWidth: 0 }}>
        <p className="strong">잠·낮잠</p>
        {logs.length === 0
          ? <p className="small muted">잔 시간만큼 뒤로 밀고, 남는 건 다른 날로</p>
          : logs.map((l) => <p key={l.id} className="small muted num">{minToHM(l.start)}–{minToHM(l.end)} · {durText(l.end - l.start)}</p>)}
      </div>
      {last?.before && !last.ev && (
        <button className="btn quiet small" onClick={() => { update((d) => undoSleep(d, today)); toast('마지막 잠 기록 취소 · 시간표 되돌림'); }}>기록 취소</button>
      )}
      <button className="btn" onClick={() => setOpen(true)}><Icon name="moon" />잤음</button>
      {open && <SleepSheet onClose={() => setOpen(false)} />}
    </div>
  );
}

function SleepSheet({ onClose }: { onClose: () => void }) {
  const { state, update, today, toast } = useStore();
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  const [now] = useState(() => Date.now());
  const clock = minToHM(new Date(now).getHours() * 60 + new Date(now).getMinutes());
  const [mode, setMode] = useState<'dur' | 'range'>('dur');
  const [h, setH] = useState('1');
  const [m, setM] = useState('0');
  const [from, setFrom] = useState('');
  const [wake, setWake] = useState(clock);

  const len = (Number(h) || 0) * 60 + (Number(m) || 0);
  const ready = !!wake && (mode === 'dur' ? len > 0 : !!from && from !== wake);
  const range = ready ? (mode === 'dur' ? rangeBack(len, wake) : rangeOf(from, wake)) : null;
  const error = !range ? null
    : range.end - range.start > 16 * 60 ? '16시간 넘음 · 시각 확인'
      : (state.sleeps ?? []).some((l) => !l.ev && l.date === today && l.start < range.end && l.end > range.start) ? '이미 기록한 잠과 겹침' : null;
  const key = range && !error ? `${range.start}-${range.end}` : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => (key ? previewSleep(state, today, range!, now) : null), [key, state, today, now]);
  const nothing = view && !view.shifted.length && !view.moved.length && !view.todos.length && !view.missed.length && !view.lessReview;

  const save = () => {
    if (!range || error) return;
    const go = view!.moved.length;
    update((d) => { applySleep(d, today, range, now); });
    toast(`잠 ${durText(range.end - range.start)} 기록${go ? ` · ${go}강 다른 날로` : nothing ? '' : ' · 오늘 안에 다 들어감'}`);
    onClose();
  };

  return (
    <Sheet title="잔 시간" onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <Seg label="입력 방법" value={mode} onChange={setMode} options={[{ value: 'dur', label: '몇 시간 잤는지' }, { value: 'range', label: '몇 시부터 몇 시' }]} />
        <div className="sleep-two">
          {mode === 'dur' ? (
            <div className="field"><span className="small">잔 시간</span>
              <span className="row sleep-dur" style={{ flexWrap: 'nowrap' }}>
                <input className="input" type="number" inputMode="numeric" min={0} max={16} value={h} onChange={(e) => setH(e.target.value)} aria-label="잔 시간(시간)" /><span className="small">시간</span>
              </span>
              <span className="row sleep-dur" style={{ flexWrap: 'nowrap', marginTop: 8 }}>
                <input className="input" type="number" inputMode="numeric" min={0} max={59} step={5} value={m} onChange={(e) => setM(e.target.value)} aria-label="잔 시간(분)" /><span className="small">분</span>
              </span>
            </div>
          ) : (
            <label className="field"><span className="small">잠든 시각</span><input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          )}
          <label className="field"><span className="small">깬 시각</span><input className="input" type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
        </div>

        {range && <p className="strong num">{minToHM(range.start)}–{minToHM(range.end)} · {durText(range.end - range.start)}</p>}
        {error && <p className="small" role="alert">{error}</p>}

        {view && (
          <div className="stack" style={{ gap: 14 }}>
            {nothing && <p className="small muted">겹친 일정 없음 · 시간표 그대로</p>}
            {view.shifted.length > 0 && (
              <div>
                <h3 className="wrap-h">오늘 안에서 미룸</h3>
                <div className="list wrap-list">
                  {view.shifted.map((x) => (
                    <div key={`${x.label}${x.to}`} className="row small"><span>{x.label}</span><span className="spacer" /><span className="num muted">{minToHM(x.from)} → {minToHM(x.to)} · {durText(x.minutes)}</span></div>
                  ))}
                </div>
              </div>
            )}
            {(view.moved.length > 0 || view.todos.length > 0) && (
              <div>
                <h3 className="wrap-h">다른 날로 넘김</h3>
                <div className="list wrap-list">
                  {view.moved.map((x) => (
                    <div key={`${x.courseId}-${x.n}`} className="row small"><span>{shortName(byId.get(x.courseId))} {unitName(byId.get(x.courseId), x.n)}</span><span className="spacer" /><span className="num muted">{x.to ? `→ ${fmtMDW(x.to)}` : '→ 3/24 이후'}</span></div>
                  ))}
                  {view.todos.map((x) => (
                    <div key={x.label} className="row small"><span>{x.label}</span><span className="spacer" /><span className="num muted">할 일 · {fmtMDW(x.due)}</span></div>
                  ))}
                  {view.finish.map((f) => (
                    <div key={f.courseId} className="row small"><span>{shortName(byId.get(f.courseId))} 예상 완강</span><span className="spacer" /><span className="num">{dateText(f.before)} → <strong>{dateText(f.after)}</strong></span></div>
                  ))}
                </div>
              </div>
            )}
            {view.missed.length > 0 && <p className="small">자는 동안 지나감 · {view.missed.join(', ')}</p>}
            {view.lessReview > 0 && <p className="small muted">저녁 복습 {durText(view.lessReview)} 줄어듦</p>}
            {view.timerStopped && <p className="small muted">켜 둔 타이머는 잠든 시각에서 정지</p>}
          </div>
        )}
        <button className="btn" style={{ justifyContent: 'center' }} disabled={!view} onClick={save}>시간표에 반영</button>
      </div>
    </Sheet>
  );
}
