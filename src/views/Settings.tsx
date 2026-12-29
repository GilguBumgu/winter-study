import { RequestBox } from '../components/Requests';
import { useRef, useState } from 'react';
import { useStore } from '../store';
import { Sheet } from '../components/ui';
import { clearState, createInitialState, exportJSON, parseBackup, saveNow } from '../storage';
import { applyUpdate, diffUpdate, isProgressUpdate, UPDATE_EXAMPLE, type Change, type ProgressUpdate } from '../lib/progressUpdate';
import { buildBaseline, doneSet, rebuildPlan } from '../lib/planner';
import { PERIOD } from '../data/seed';
import { fmtMD } from '../lib/date';
import type { AppState, Settings as S } from '../types';
import { AcademySettings } from '../components/Academy';
import { ExternalSettings, SyncSettings } from '../components/Sync';

type Pending =
  | { kind: 'update'; data: ProgressUpdate; changes: Change[]; unknown: string[] }
  | { kind: 'backup'; data: AppState };

export default function Settings({ go, params }: { go: (r: string) => void; params?: URLSearchParams }) {
  const { state, update, replace, today, toast } = useStore();
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parse = (raw: string) => {
    setErr(null);
    try {
      const obj = JSON.parse(raw);
      if (isProgressUpdate(obj)) {
        const { changes, unknown } = diffUpdate(state, obj);
        setPending({ kind: 'update', data: obj, changes, unknown });
        return;
      }
      const backup = parseBackup(raw);
      if (backup) { setPending({ kind: 'backup', data: backup }); return; }
      setErr('형식을 알아보지 못했어요. 백업 파일이거나 진도 업데이트 JSON(courses/releases)이어야 합니다.');
    } catch (e) {
      setErr(`JSON 문법 오류: ${(e as Error).message}`);
    }
  };

  const download = () => {
    const blob = new Blob([exportJSON(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `winter-study-backup-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(exportJSON(state)); toast('백업 JSON을 복사했어요.'); }
    catch { toast('복사가 막혔어요. 파일로 내보내기를 써 주세요.'); }
  };

  const setNum = (k: keyof S, v: string, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    update((d) => { (d.settings[k] as number) = Math.max(min, Math.min(max, n)); });
  };
  const setStr = (k: keyof S, v: string) => update((d) => { (d.settings[k] as string) = v; });
  const s = state.settings;
  const lectureMin = (avg: number) => Math.round(avg / s.speed);

  return (
    <div className="page fade-in">
      <div className="page-head"><div><h1>설정</h1><p>동기화·백업·진도 업데이트·시간표 기준값.</p></div></div>

      <section className="section">
        <h2>앱 수정 요청</h2>
        <RequestBox />
      </section>

      <section className="section">
        <h2>기기 간 동기화</h2>
        <SyncSettings initialCode={params?.get('sync')} initialFb={params?.get('fb')} />
      </section>

      <section className="section">
        <h2>외부 연결 · 캘린더 AI</h2>
        <ExternalSettings />
      </section>

      <section className="section">
        <h2>영어 숙제 앱 연결</h2>
        <AcademySettings />
      </section>

      <section className="section">
        <h2>백업 내보내기</h2>
        <div className="card stack" style={{ gap: 12 }}>
          <p className="small muted">아이패드 ↔ PC로 옮길 때 사용. 내보낸 파일을 다른 기기에서 아래 "가져오기"로 불러오면 됩니다.</p>
          <div className="row wrap">
            <button className="btn" onClick={download}>JSON 파일로 내보내기</button>
            <button className="btn ghost" onClick={copy}>클립보드에 복사</button>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>가져오기 · 진도 업데이트</h2>
        <div className="card stack" style={{ gap: 12 }}>
          <p className="small muted">백업 파일 또는 Claude 채팅에서 받은 진도 JSON을 붙여 넣으세요. 바뀌는 내용을 먼저 보여 드리고, 확인을 눌러야 저장됩니다.</p>
          <label className="sr-only" htmlFor="import-text">JSON 붙여넣기</label>
          <textarea id="import-text" className="input" placeholder={UPDATE_EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
          {err && <p className="small strong" role="alert">{err}</p>}
          <div className="row wrap">
            <button className="btn" disabled={!text.trim()} onClick={() => parse(text)}>변경 내용 보기</button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}>파일 선택</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) parse(await f.text());
              e.target.value = '';
            }} />
          </div>
          <details className="small">
            <summary className="muted" style={{ cursor: 'pointer', minHeight: 32 }}>강좌 id 목록</summary>
            <p className="muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
              {state.courses.filter((c) => !c.upcoming).map((c) => <span key={c.id} style={{ display: 'inline-block', marginRight: 14 }}><code>{c.id}</code> {c.name}</span>)}
            </p>
          </details>
        </div>
      </section>

      <section className="section">
        <h2>시간표 · 계획 기준</h2>
        <div className="card">
          <div className="settings-grid">
            <label className="field">공부 시작<input className="input" type="time" value={s.startTime} onChange={(e) => setStr('startTime', e.target.value)} /></label>
            <label className="field">공부 끝 (00:00 = 밤 12시)<input className="input" type="time" value={s.endTime ?? '00:00'} onChange={(e) => setStr('endTime', e.target.value)} /></label>
            <label className="field">점심 시작<input className="input" type="time" value={s.lunchStart} onChange={(e) => setStr('lunchStart', e.target.value)} /></label>
            <label className="field">저녁 시작<input className="input" type="time" value={s.dinnerStart} onChange={(e) => setStr('dinnerStart', e.target.value)} /></label>
            <label className="field">식사 시간(분)<input className="input num" type="number" value={s.mealMinutes} onChange={(e) => setNum('mealMinutes', e.target.value, 30, 180)} /></label>
            <label className="field">배속<input className="input num" type="number" step="0.1" value={s.speed} onChange={(e) => setNum('speed', e.target.value, 1, 2.5)} /></label>
            <label className="field">수학 하루 세트 수<input className="input num" type="number" value={s.mathSetsPerDay} onChange={(e) => setNum('mathSetsPerDay', e.target.value, 1, 3)} /></label>
            <label className="field">과학 소단원 미지정 시 강 수<input className="input num" type="number" value={s.sciPerDay} onChange={(e) => setNum('sciPerDay', e.target.value, 1, 5)} /></label>
            <label className="field">일요일 보충 최대 강 수<input className="input num" type="number" value={s.sundayCatchup} onChange={(e) => setNum('sundayCatchup', e.target.value, 0, 6)} /></label>
            <label className="field">IDEA 확통 순열과 조합 끝 강<input className="input num" type="number" value={s.ideaStatPermUpTo} onChange={(e) => setNum('ideaStatPermUpTo', e.target.value, 1, 27)} /></label>
            <label className="field">하루 목표 시간<input className="input num" type="number" value={s.dailyTargetHours} onChange={(e) => setNum('dailyTargetHours', e.target.value, 1, 16)} /></label>
            <label className="field">국어·통사 배분 목표일<input className="input" type="date" value={s.spreadTarget} onChange={(e) => setStr('spreadTarget', e.target.value)} /></label>
            <label className="field">자리 비움 자동 정지(초)<input className="input num" type="number" value={s.idlePauseSec} onChange={(e) => setNum('idlePauseSec', e.target.value, 0, 600)} /></label>
            <label className="field">'잠드셨나요?' 기준(시간)<input className="input num" type="number" value={s.longSessionWarnHours} onChange={(e) => setNum('longSessionWarnHours', e.target.value, 1, 16)} /></label>
            <label className="field">화면 테마
              <select className="input" value={s.theme ?? 'system'} onChange={(e) => update((d) => { d.settings.theme = e.target.value as 'light' | 'dark' | 'system'; })}>
                <option value="system">기기 설정 따르기</option>
                <option value="light">밝게</option>
                <option value="dark">어둡게</option>
              </select>
            </label>
          </div>
          <p className="small muted" style={{ marginTop: 16 }}>
            {s.speed}배속이면 킥오프 대수 1강 ≈ {lectureMin(61)}분, 수학 1세트(개념 강 + 문풀 강) ≈ 강의 {lectureMin(60) * 2}분 + 문제풀이로 약 3시간. 과학은 커리큘럼에서 소단원을 나눠 두면 한 번에 소단원 하나씩 배치합니다.
            자리 비움 0초 = 끔(인강을 골라 둔 타이머는 원래 안 멈춤). 하루 경계는 새벽 5시. 강 수·우선순위 관련 값을 바꾸면 계획표에서 재배치해야 날짜에 반영됩니다.
          </p>
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn ghost small" onClick={() => go('plan?resched=1')}>재배치하러 가기</button>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>기준 목표 · 초기화</h2>
        <div className="card stack" style={{ gap: 14 }}>
          <div className="row wrap">
            <div style={{ flex: '1 1 280px' }}>
              <p className="strong">기준 목표 다시 잡기</p>
              <p className="small muted">성취도의 "계획 대비"는 처음 주간 목표표가 기준입니다. 강의 출시 등으로 기준을 새로 잡고 싶을 때만 쓰세요. ({fmtMD(today < PERIOD.vacationStart ? PERIOD.vacationStart : today)}부터, 지금 진도 기준)</p>
            </div>
            <button className="btn quiet" onClick={() => {
              if (!confirm('기준 목표를 지금 진도 기준으로 다시 만들까요? 앞섬/뒤처짐 계산이 새로 시작됩니다.')) return;
              update((d) => {
                const from = today < PERIOD.vacationStart ? PERIOD.vacationStart : today;
                d.baselineInitial = Object.fromEntries(d.courses.map((c) => [c.id, doneSet(d, c.id).size]));
                d.baseline = buildBaseline(d.courses, d, d.settings, from);
                d.plan = rebuildPlan(d, today);
              });
              toast('기준 목표를 새로 잡았어요.');
            }}>다시 잡기</button>
          </div>
          <div className="row wrap" style={{ borderTop: '1px solid var(--divider)', paddingTop: 14 }}>
            <div style={{ flex: '1 1 280px' }}>
              <p className="strong">처음 상태로 초기화</p>
              <p className="small muted">모든 체크·기록·설정을 지우고 12/21 기준 데이터로 돌아갑니다. 먼저 백업을 내보내 두세요.</p>
            </div>
            <button className="btn quiet" onClick={() => {
              if (!confirm('정말 초기화할까요? 되돌릴 수 없습니다.')) return;
              clearState();
              replace(createInitialState());
              toast('초기화했어요.');
            }}>초기화</button>
          </div>
        </div>
      </section>

      <p className="tiny muted">글꼴: 구름 산스(구름, SIL OFL 1.1) · SUIT(SUNN, SIL OFL 1.1). 데이터는 이 기기에 저장되고, 동기화를 켜면 같은 코드를 쓰는 기기끼리 Firebase로 맞춥니다.</p>

      {pending && (
        <Sheet title={pending.kind === 'update' ? '진도 업데이트 확인' : '백업 불러오기'} onClose={() => setPending(null)}>
          {pending.kind === 'update' ? (
            <div className="stack" style={{ gap: 14 }}>
              <p className="small muted">
                {pending.data.source ? `출처: ${pending.data.source}` : ''}{pending.data.checkedAt ? ` · 확인 ${pending.data.checkedAt.replace('T', ' ').slice(0, 16)}` : ''}
              </p>
              {pending.changes.length === 0 ? <p>바뀌는 내용이 없어요.</p> : (
                <div className="card flush table-wrap">
                  <table className="table">
                    <thead><tr><th>강좌</th><th>항목</th><th className="r">이전</th><th className="r">이후</th></tr></thead>
                    <tbody>
                      {pending.changes.map((c, i) => (
                        <tr key={i}><td className="small strong">{c.name}</td><td className="small">{c.field}</td><td className="r small muted num">{c.before}</td><td className="r small strong num">{c.after}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {pending.unknown.length > 0 && <p className="small strong">모르는 id라 건너뜀: {pending.unknown.join(', ')}</p>}
              <div className="row">
                <span className="spacer" />
                <button className="btn quiet" onClick={() => setPending(null)}>취소</button>
                <button className="btn" disabled={pending.changes.length === 0} onClick={() => {
                  const hasRelease = pending.changes.some((c) => c.field === '출시' || c.field === '총 강 수');
                  update((d) => applyUpdate(d, pending.data));
                  setPending(null);
                  setText('');
                  toast(hasRelease ? '반영했어요. 출시·강 수가 바뀌어 재배치를 권해요.' : '진도를 반영했어요.');
                  if (hasRelease) go('plan?resched=1');
                }}>반영하기</button>
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              <p>이 기기의 데이터를 백업 내용으로 <span className="strong">통째로 바꿉니다.</span></p>
              <div className="card small stack">
                <p>체크한 강: {Object.values(pending.data.progress).reduce((a, p) => a + Object.keys(p.done).length, 0)}개 (지금 {Object.values(state.progress).reduce((a, p) => a + Object.keys(p.done).length, 0)}개)</p>
                <p>공부 기록: {pending.data.sessions.length}건 (지금 {state.sessions.length}건)</p>
                <p>만든 날: {pending.data.createdAt.slice(0, 10)}</p>
              </div>
              <div className="row">
                <span className="spacer" />
                <button className="btn quiet" onClick={() => setPending(null)}>취소</button>
                <button className="btn" onClick={() => { replace(pending.data); saveNow(pending.data); setPending(null); setText(''); toast('백업을 불러왔어요.'); }}>바꾸기</button>
              </div>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
