import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { addDays, fmtMD } from '../lib/date';
import {
  HW_APP_URL, STATUS_LABEL, academyLogin, academyLogout, academyRefresh, homeworkFor, isLive, pendingWords, useAcademy,
} from '../lib/academy';

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.round(m / 60)}시간 전`;
};

/** 오늘 화면: 영어 단어 블록 안 — 아직 통과 못 한 단어 진도 */
export function AcademyWords() {
  const { today } = useStore();
  const a = useAcademy();
  useEffect(() => { academyRefresh(false); }, []);
  if (!a.connected || !a.data) return null;
  const words = pendingWords(a.data, today);
  if (!words.length) return <p className="small muted" style={{ marginTop: 6 }}>학원 단어 진도 · 밀린 범위 없음</p>;
  return (
    <div className="small" style={{ marginTop: 8 }}>
      <p className="muted tiny">학원 단어 진도 (아직 통과 전)</p>
      {words.slice(0, 3).map((w, i) => (
        <p key={i}><span className="strong">{w.text}</span>{w.retry ? <span className="muted"> · 재시험 {w.retry}</span> : ''}</p>
      ))}
      {words.length > 3 && <p className="tiny muted">외 {words.length - 3}개</p>}
    </div>
  );
}

/** 오늘 화면: 영어 숙제(또는 코칭) 블록 안 — 학원 과제 */
export function AcademyHomework() {
  const { today } = useStore();
  const a = useAcademy();
  if (!a.connected) return null;
  const list = homeworkFor(a.data, today, addDays(today, -14), addDays(today, 3));
  return (
    <div className="small" style={{ marginTop: 8 }}>
      {a.data && list.length === 0 && <p className="muted">학원 과제 · 남은 것 없음</p>}
      {list.map((x, i) => {
        const late = isLive(x) && x.date < today;
        return (
          <p key={i} style={{ color: x.status === 'done' ? 'var(--ink-56)' : undefined, textDecoration: x.status === 'done' ? 'line-through' : undefined }}>
            <span className="num muted">{x.date === today ? '오늘' : fmtMD(x.date)}</span>{' '}
            {x.name}{x.wb ? <span className="muted"> ({x.wb})</span> : ''}{' '}
            <span className={late || x.status === 'fail' ? 'strong' : 'muted'}>· {late && x.status === 'none' ? '밀림' : STATUS_LABEL[x.status] ?? x.status}</span>
          </p>
        );
      })}
      <div className="row" style={{ gap: 16 }}>
        <a className="link-btn small" href={HW_APP_URL} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>숙제 앱 열기</a>
        {a.error ? <span className="tiny muted">{a.error}</span> : a.fetchedAt ? <span className="tiny muted">{ago(a.fetchedAt)} 받음</span> : null}
      </div>
    </div>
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
