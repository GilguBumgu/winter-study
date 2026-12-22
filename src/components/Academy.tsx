import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Icon, Sheet } from './ui';
import { WM_KIND_LABEL, lessonKey, parseWmRange, parseWordText, wmKey, wmLeft, wmPick, wmToday, type WmKind } from '../lib/wordmaster';
import { addDays, fmtMD } from '../lib/date';
import {
  HW_APP_URL, STATUS_LABEL, type Assignment, academyLogin, academyLogout, academyRefresh, homeworkFor, isLive, pendingWords, useAcademy,
} from '../lib/academy';

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.round(m / 60)}시간 전`;
};

/** 오늘 화면: 영어 단어 블록 안 — 수업 단어·워드마스터 체크리스트(친 것만 체크, 못 친 건 다음 날로) */
export function AcademyWords() {
  const { state, update, today } = useStore();
  const a = useAcademy();
  const [dayEdit, setDayEdit] = useState(false);
  useEffect(() => { academyRefresh(false); }, []);
  if (!a.connected || !a.data) return null;
  const checks = state.wordChecks ?? {};
  const toggle = (key: string) => update((d) => {
    const m = (d.wordChecks ??= {});
    if (m[key]) delete m[key]; else m[key] = today;
    // 오래된 체크 기록 정리(60일)
    const old = addDays(today, -60);
    for (const k of Object.keys(m)) if (m[k] < old) delete m[k];
  });
  // 수업 단어: 전에 친 건 숨기고, 오늘 친 건 체크된 채로, 못 친 건 계속 남김
  const lesson = homeworkFor(a.data, today, addDays(today, -14), addDays(today, 3), true)
;
  const words = pendingWords(a.data, today).map((w) => ({ ...w, ...parseWordText(w.text) }));
  const wm = words.filter((w) => w.wm);
  // 워드마스터: 뜻·철자마다 가장 앞 진도 하나에서 오늘 칠 번호 하나
  const wmRows = (['mean', 'spell', null] as (WmKind | null)[]).flatMap((k) => {
    const first = wm.filter((w) => w.kind === k).sort((x, y) => x.start - y.start)[0];
    const r = first && parseWmRange(first.text);
    if (!first || !r) return [];
    const kk = k ?? 'etc';
    const own = state.wmStart?.[kk];
    const from = own ?? r.from;
    return wmPick(checks, (n) => wmKey(kk, n), from, Math.max(r.to, from + 200), today).map((n) => ({ key: wmKey(kk, n), kind: k, n, book: r.book, retry: first.retry, last: n === r.to }));
  });
  const rest = words.filter((w) => !w.wm);
  return (
    <div className="small stack" style={{ marginTop: 8, gap: 10 }}>
      {lesson.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <p className="muted tiny">수업 단어 (학원 과제 · 다음 수업 전까지) · 외운 것 체크</p>
          {lesson.map((x) => {
            const key = lessonKey(x);
            const on = !!checks[key] || x.status === 'done';
            const late = isLive(x) && x.date < today;
            return (
              <button key={key} className={`wchk${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(key)}>
                <Icon name="check" />
                <span><span className="num muted">{x.date === today ? '오늘' : fmtMD(x.date)}</span> {x.name}{x.wb ? <span className="muted"> ({x.wb})</span> : ''}{' '}
                  <span className={late || x.status === 'fail' ? 'strong' : 'muted'}>· {late && x.status === 'none' ? '밀림' : STATUS_LABEL[x.status] ?? x.status}</span></span>
              </button>
            );
          })}
        </div>
      )}
      {wmRows.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 8 }}>
            <p className="muted tiny" style={{ flex: 1 }}>워드마스터 · 오늘 칠 Day (못 치면 내일 그대로)</p>
            <button className="link-btn tiny" onClick={() => setDayEdit(true)}>Day 바꾸기</button>
          </div>
          {dayEdit && <WmDaySheet rows={wmRows.map((w) => ({ kind: w.key.split(':')[1], label: w.kind ? WM_KIND_LABEL[w.kind] : '워드마스터', n: w.n }))} onClose={() => setDayEdit(false)} />}
          {wmRows.map((w) => {
            const on = !!checks[w.key];
            return (
              <button key={w.key} className={`wchk${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(w.key)}>
                <Icon name="check" />
                <span>{w.kind && <span className="muted">{WM_KIND_LABEL[w.kind]} </span>}<span className="strong num">Day {w.n}</span>
                  <span className="muted"> · {w.book}{w.retry ? ` · 재시험 ${w.retry}` : ''}</span></span>
              </button>
            );
          })}
        </div>
      )}
      {rest.length > 0 ? (
        <div>
          <p className="muted tiny">학원 단어 진도 (아직 통과 전)</p>
          {rest.slice(0, 3).map((w, i) => (
            <p key={i}><span className="strong">{w.text}</span>{w.retry ? <span className="muted"> · 재시험 {w.retry}</span> : ''}</p>
          ))}
          {rest.length > 3 && <p className="tiny muted">외 {rest.length - 3}개</p>}
        </div>
      ) : !lesson.length && !wmRows.length ? <p className="muted">학원 단어 · 밀린 범위 없음</p> : null}
    </div>
  );
}

/** 워드마스터 뜻·철자 Day를 각각 맞추기: 정한 Day부터 하루 하나씩, 못 치면 그대로 */
function WmDaySheet({ rows, onClose }: { rows: { kind: string; label: string; n: number }[]; onClose: () => void }) {
  const { update, toast, today } = useStore();
  const [val, setVal] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.kind, String(r.n)])));
  const save = () => {
    update((d) => {
      const m = (d.wmStart ??= {});
      const c = (d.wordChecks ??= {});
      for (const r of rows) {
        const n = Math.floor(Number(val[r.kind]));
        if (!Number.isFinite(n) || n < 0) continue;
        m[r.kind] = n;
        // 새로 정한 Day부터 다시 보이도록 그 Day 이후의 지난 체크는 지움
        for (const k of Object.keys(c)) if (k.startsWith(`W:${r.kind}:`) && Number(k.split(':')[2]) >= n && c[k] < today) delete c[k];
      }
    });
    toast('바꿨어요.'); onClose();
  };
  return (
    <Sheet title="워드마스터 Day 맞추기" onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="small muted">오늘 칠 Day를 뜻·철자 따로 적어 주세요. 그 Day부터 하루 하나씩 나오고, 체크 못 한 Day는 다음 날 그대로 나와요.</p>
        <div className="settings-grid">
          {rows.map((r) => (
            <label key={r.kind} className="field">{r.label} Day
              <input className="input num" type="number" inputMode="numeric" value={val[r.kind] ?? ''} onChange={(e) => setVal({ ...val, [r.kind]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="row wrap">
          <button className="btn" type="submit">저장</button>
          <button type="button" className="btn quiet" onClick={() => { update((d) => { delete d.wmStart; }); toast('학원 진도대로 돌렸어요.'); onClose(); }}>학원 진도대로</button>
        </div>
      </form>
    </Sheet>
  );
}

function AsgLine({ x, today }: { x: Assignment; today: string }) {
  const late = isLive(x) && x.date < today;
  return (
    <p style={{ color: x.status === 'done' ? 'var(--ink-56)' : undefined, textDecoration: x.status === 'done' ? 'line-through' : undefined }}>
      <span className="num muted">{x.date === today ? '오늘' : fmtMD(x.date)}</span>{' '}
      {x.name}{x.wb ? <span className="muted"> ({x.wb})</span> : ''}{' '}
      <span className={late || x.status === 'fail' ? 'strong' : 'muted'}>· {late && x.status === 'none' ? '밀림' : STATUS_LABEL[x.status] ?? x.status}</span>
    </p>
  );
}

/** 오늘 화면: 영어 단어 블록 안 — 워드마스터 스스로 하기(앞 번호부터 하루 뜻·철자 n개, 못 하면 내일 그대로) */
export function WordMasterBlock() {
  const { state, update, today } = useStore();
  const [edit, setEdit] = useState(false);
  const wm = state.wordMaster;
  const a = useAcademy();
  // 학원 진도에 워드마스터가 이미 있으면 그쪽을 따르고, 따로 만들기 버튼은 숨긴다
  const fromAcademy = a.connected && pendingWords(a.data, today).some((w) => parseWordText(w.text).wm);
  if (!wm) {
    if (fromAcademy) return null;
    return (
      <>
        <button className="link-btn small" style={{ marginTop: 6 }} onClick={() => setEdit(true)}>워드마스터 계획 만들기</button>
        {edit && <WordMasterSheet onClose={() => setEdit(false)} />}
      </>
    );
  }
  const toggle = (k: WmKind, n: number) => update((d) => {
    const m = d.wordMaster; if (!m) return;
    const key = String(n);
    if (m.done[k][key]) delete m.done[k][key]; else m.done[k][key] = today;
  });
  const leftAll = wmLeft(wm, 'mean') + wmLeft(wm, 'spell');
  return (
    <div className="small stack wm" style={{ marginTop: 8, gap: 6 }}>
      <div className="row" style={{ gap: 8 }}>
        <p className="muted tiny" style={{ flex: 1 }}>{wm.title} · 앞 번호부터 {wm.perDay}개씩, 못 끝내면 내일 그대로</p>
        <button className="link-btn tiny" onClick={() => setEdit(true)}>바꾸기</button>
      </div>
      {leftAll === 0 ? <p className="strong">{wm.title} 끝까지 다 했어요.</p> : (['mean', 'spell'] as WmKind[]).map((k) => {
        const list = wmToday(wm, k, today);
        if (!list.length) return null;
        return (
          <div key={k} className="wm-row">
            <span className="wm-kind">{WM_KIND_LABEL[k]}</span>
            {list.map((n) => {
              const on = !!wm.done[k][String(n)];
              return (
                <button key={n} className={`wm-item${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(k, n)}>
                  <Icon name="check" />{wm.unit ? `${wm.unit} ${n}` : `${n}`}
                </button>
              );
            })}
          </div>
        );
      })}
      {edit && <WordMasterSheet onClose={() => setEdit(false)} />}
    </div>
  );
}

function WordMasterSheet({ onClose }: { onClose: () => void }) {
  const { state, update, toast } = useStore();
  const wm = state.wordMaster;
  const [title, setTitle] = useState(wm?.title ?? '워드마스터');
  const [unit, setUnit] = useState(wm?.unit ?? 'Day');
  const [from, setFrom] = useState(String(wm?.from ?? 1));
  const [to, setTo] = useState(String(wm?.to ?? 40));
  const [per, setPer] = useState(String(wm?.perDay ?? 2));
  const save = () => {
    const f = Math.max(0, Math.floor(Number(from))), t = Math.floor(Number(to)), p = Math.max(1, Math.floor(Number(per)));
    if (!Number.isFinite(f) || !Number.isFinite(t) || t < f) { toast('번호 범위를 확인해 주세요.'); return; }
    update((d) => {
      d.wordMaster = { title: title.trim() || '워드마스터', unit: unit.trim(), from: f, to: t, perDay: p, done: d.wordMaster?.done ?? { mean: {}, spell: {} } };
    });
    toast('저장했어요.'); onClose();
  };
  return (
    <Sheet title="워드마스터 계획" onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="small muted">앞 번호부터 하루에 뜻·철자를 정한 개수만큼 보여 줘요. 체크 못 한 번호는 다음 날 똑같이 다시 나와요.</p>
        <label className="field">책 이름<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="settings-grid">
          <label className="field">번호 앞말<input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Day" /></label>
          <label className="field">시작 번호<input className="input num" type="number" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field">끝 번호<input className="input num" type="number" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="field">하루 개수(뜻·철자 각각)<input className="input num" type="number" inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} /></label>
        </div>
        <div className="row wrap">
          <button className="btn" type="submit">저장</button>
          {wm && <button type="button" className="btn quiet" onClick={() => { if (confirm('워드마스터 계획과 체크 기록을 지울까요?')) { update((d) => { delete d.wordMaster; }); toast('지웠어요.'); onClose(); } }}><Icon name="trash" />지우기</button>}
        </div>
      </form>
    </Sheet>
  );
}

/** 오늘 화면: 영어 숙제(또는 코칭) 블록 안 — 학원 과제 */
export function AcademyHomework({ standalone = false }: { standalone?: boolean }) {
  const { today } = useStore();
  const a = useAcademy();
  if (!a.connected) return null;
  const list = homeworkFor(a.data, today, addDays(today, -14), addDays(today, 3));
  const body = (
    <div className="small" style={{ marginTop: standalone ? 0 : 8 }}>
      {a.data && list.length === 0 && <p className="muted">학원 과제 · 남은 것 없음</p>}
      {list.map((x, i) => <AsgLine key={i} x={x} today={today} />)}
      <div className="row" style={{ gap: 16 }}>
        <a className="link-btn small" href={HW_APP_URL} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>숙제 앱 열기</a>
        {a.error ? <span className="tiny muted">{a.error}</span> : a.fetchedAt ? <span className="tiny muted">{ago(a.fetchedAt)} 받음</span> : null}
      </div>
    </div>
  );
  if (!standalone) return body;
  return (
    <section className="section" aria-label="영어 숙제">
      <div className="section-head"><h2>영어 숙제</h2></div>
      <div className="card">{body}</div>
    </section>
  );
}

/** 설정 화면: 연결·새로고침·해제 */
export function AcademySettings() {
  const a = useAcademy();
  const { toast } = useStore();
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');

  if (!a.connected) {
    return (
      <form className="card stack" style={{ gap: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        try { await academyLogin(user, pw); setPw(''); toast('영어 숙제 앱과 연결했어요.'); } catch { /* 오류는 아래에 표시 */ }
      }}>
        <p className="small muted">영어 숙제 앱(unified-sys) 학생 계정으로 한 번 로그인하면, 오늘 화면의 영어 블록에 학원 과제와 단어 진도가 뜹니다. 읽기만 하고, 비밀번호는 저장하지 않습니다(로그인 토큰만 이 기기에 저장).</p>
        <div className="settings-grid">
          <label className="field">아이디<input className="input" autoComplete="username" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} required /></label>
          <label className="field">비밀번호<input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        </div>
        {a.error && <p className="small strong" role="alert">{a.error}</p>}
        <div className="row"><button className="btn" disabled={a.loading || !user || !pw}>{a.loading ? '연결 중…' : '연결하기'}</button></div>
      </form>
    );
  }
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <p><span className="strong">{a.data?.name ?? '학생'}</span>{a.data?.org ? <span className="muted"> · {a.data.org}</span> : ''} 계정과 연결됨</p>
      <p className="small muted">
        과제 {(a.data?.assignments ?? []).filter(isLive).length}개 남음 · {a.fetchedAt ? `${ago(a.fetchedAt)} 받음` : '아직 못 받음'}
      </p>
      {a.error && <p className="small strong" role="alert">{a.error}</p>}
      <div className="row wrap">
        <button className="btn ghost" disabled={a.loading} onClick={() => academyRefresh(true)}>{a.loading ? '받는 중…' : '지금 새로 받기'}</button>
        <button className="btn quiet" onClick={async () => { if (confirm('연결을 끊을까요? 이 기기에 저장된 로그인 토큰과 받아 둔 과제가 지워집니다.')) { await academyLogout(); toast('연결을 끊었어요.'); } }}>연결 해제</button>
      </div>
    </div>
  );
}
