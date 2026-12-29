import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useStore, useNow } from '../store';
import { Icon, Sheet } from './ui';
import { QrScan } from './QrScan';
import {
  applyInboxDoc, deviceName, disconnect, rotateCode, isCodeShape, join, joinLink, normalizeCode, parseJoinInput, peek, prettyCode, refreshConfigured,
  startNew, syncNow, useSync, type SyncSnap,
} from '../lib/sync';
import { getFbConfig, parseFbConfig, setFbConfig, unpackFb, type FbConfig } from '../lib/fbconfig';
import { applyInboxItem, parseInbox } from '../lib/inbox';
import { checkLock, lockedFor, makeLock, noteTry } from '../lib/lock';
import RULES from '../../firebase/firestore.rules?raw';

const ago = (ms: number) => {
  const s = Math.round((Date.now() - ms) / 1000);
  return s < 30 ? '방금' : s < 3600 ? `${Math.max(1, Math.round(s / 60))}분 전` : `${Math.round(s / 3600)}시간 전`;
};

export function syncLine(s: SyncSnap): string {
  if (!s.enabled) return '';
  switch (s.status) {
    case 'syncing': return '동기화 중…';
    case 'offline': return '오프라인 · 연결 시 자동 동기화';
    case 'error': return '동기화 오류';
    default: return s.lastSyncAt ? `동기화됨 · ${ago(s.lastSyncAt)}` : '동기화 켜짐';
  }
}

export function SyncBadge() {
  const s = useSync();
  useNow(s.enabled, 30_000);
  if (!s.enabled) return null;
  return <p className={`sync-badge${s.status === 'error' || s.status === 'offline' ? ' warn' : ''}`} role="status">{syncLine(s)}</p>;
}

function QR({ text }: { text: string }) {
  const path = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return (
    <svg className="qr" viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`} role="img" aria-label="다른 기기 연결용 QR 코드" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={path.n + 4} height={path.n + 4} fill="#fff" />
      <path d={path.d} fill="#1d1d1f" />
    </svg>
  );
}

async function copyText(t: string, toast: (m: string) => void, ok: string) {
  try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast('복사 차단됨 · 길게 눌러 복사'); }
}

/** Firebase 프로젝트 연결(처음 한 번) */
function FirebaseSetup({ onDone }: { onDone?: () => void }) {
  const { toast } = useStore();
  const [text, setText] = useState('');
  const parsed = text ? parseFbConfig(text) : null;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <ol className="steps small">
        <li><span className="strong">console.firebase.google.com</span> → 프로젝트 추가(이름 아무거나, 애널리틱스는 꺼도 됨)</li>
        <li>왼쪽 <span className="strong">빌드 → Firestore Database → 데이터베이스 만들기</span> · 위치 <span className="strong">asia-northeast3 (서울)</span> · 프로덕션 모드</li>
        <li>Firestore의 <span className="strong">규칙</span> 탭에 아래 규칙을 통째로 붙여 넣고 <span className="strong">게시</span></li>
        <li>톱니바퀴 <span className="strong">프로젝트 설정 → 내 앱 → 웹(&lt;/&gt;)</span>으로 앱 등록 → 나오는 <code>firebaseConfig</code>를 복사해서 아래에 붙여 넣기</li>
      </ol>
      <details>
        <summary className="small strong">3번에 붙여 넣을 보안 규칙</summary>
        <pre className="code-block">{RULES}</pre>
        <button className="btn small quiet" onClick={() => copyText(RULES, toast, '보안 규칙 복사됨')}>규칙 복사</button>
      </details>
      <label className="field">firebaseConfig 붙여 넣기
        <textarea className="input" style={{ minHeight: 120 }} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'const firebaseConfig = {\n  apiKey: "…",\n  authDomain: "….firebaseapp.com",\n  projectId: "…",\n  …\n};'} spellCheck={false} />
      </label>
      {text && <p className="small">{parsed ? `프로젝트 ${parsed.projectId} 확인됨` : 'apiKey·projectId 없음 · 중괄호 { } 전체 붙여 넣기'}</p>}
      <div className="row"><button className="btn" disabled={!parsed} onClick={() => { setFbConfig(parsed); refreshConfigured(); toast('Firebase 연결됨'); onDone?.(); }}>저장</button></div>
    </div>
  );
}

const day = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}`; };
const seen = (ms: number) => (Date.now() - ms < 86400_000 ? ago(ms) : day(ms));

/** 비밀번호 정하기(처음·바꾸기) 또는 입력하기 */
function LockForm({ mode, onOk, onCancel }: { mode: 'set' | 'enter'; onOk: () => void; onCancel: () => void }) {
  const { state, update } = useStore();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr(null);
    if (mode === 'set') {
      if (a.length < 4) { setErr('4자 이상 필요'); return; }
      if (a !== b) { setErr('두 칸 불일치'); return; }
    } else if (lockedFor() > 0) { setErr(`잠김 · ${Math.ceil(lockedFor() / 1000)}초 뒤 재시도`); return; }
    setBusy(true);
    try {
      if (mode === 'set') { const l = await makeLock(a); update((d) => { d.deviceLock = l; }); onOk(); return; }
      const ok = !!state.deviceLock && await checkLock(a, state.deviceLock);
      noteTry(ok);
      if (ok) onOk();
      else { setA(''); setErr(lockedFor() > 0 ? '5회 오류 · 1분 잠김' : '비밀번호 불일치'); }
    } catch { setErr('확인 실패 · 재시도 필요'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title={mode === 'set' ? '기기 관리 비밀번호 정하기' : '비밀번호 입력'} onClose={onCancel}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field">비밀번호<input className="input" type="password" autoComplete={mode === 'set' ? 'new-password' : 'current-password'} autoFocus value={a} onChange={(e) => setA(e.target.value)} /></label>
        {mode === 'set' && <label className="field">한 번 더<input className="input" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>}
        {err && <p className="small strong" role="alert">{err}</p>}
        {mode === 'set' && <p className="small muted">4자 이상 · 모든 기기 공통 · 다른 곳과 다른 비밀번호 사용</p>}
        <div className="row"><button className="btn" type="submit" disabled={busy || !a}>{busy ? '확인하는 중…' : mode === 'set' ? '정하기' : '열기'}</button></div>
      </form>
    </Sheet>
  );
}

/** 연결된 기기: 이름 바꾸기 · 연결 끊기 · 코드 바꾸기 */
function Devices({ onRotated }: { onRotated: () => void }) {
  const s = useSync();
  const { state, update, toast } = useStore();
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [rot, setRot] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [pw, setPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = Object.entries(state.devices ?? {}).sort(([a, x], [b, y]) => (a === s.device ? -1 : b === s.device ? 1 : y.lastSeen - x.lastSeen));
  const label = (id: string) => state.devices?.[id]?.name || deviceName(id);
  const kick = (id: string) => {
    if (!window.confirm(`'${label(id)}' 연결 해제? 그 기기의 기존 기록은 유지`)) return;
    update((d) => { const x = d.devices?.[id]; if (x) { x.kicked = Date.now(); delete x.left; } });
    toast(`'${label(id)}' 연결 해제됨`);
  };
  const rotate = async () => {
    setBusy(true);
    try {
      const closed = await rotateCode(wipe);
      setRot(false); onRotated();
      toast(closed ? '모두 연결 해제 · 새 코드 적용됨' : '새 코드 적용됨 · 옛 코드 삭제 실패, 재시도 필요');
    } catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <section className="stack" style={{ gap: 8 }} aria-label="연결된 기기">
      <h3>연결된 기기</h3>
      <div className="dev-list">
        {list.map(([id, x]) => (
          <div key={id} className="row wrap dev-row">
            <div style={{ flex: '1 1 90px', minWidth: 0 }}>
              <p className="strong" style={{ overflowWrap: 'anywhere' }}>{label(id)}{id === s.device && <span className="muted" style={{ fontWeight: 400 }}> · 이 기기</span>}</p>
              <p className="tiny muted">{x.kicked
                ? x.left ? `${day(x.left)} 연결 해제됨` : '해제 대기 · 그 기기에서 앱 실행 시 해제'
                : `${x.name ? `${deviceName(id)} · ` : ''}마지막 접속 ${id === s.device ? '지금' : seen(x.lastSeen)} · ${day(x.joinedAt)}부터`}</p>
            </div>
            {!x.kicked && <button className="btn small quiet" aria-label={`${label(id)} 이름 바꾸기`} onClick={() => setEdit({ id, name: x.name ?? '' })}>이름</button>}
            {!x.kicked && id !== s.device && <button className="btn small quiet" aria-label={`${label(id)} 연결 끊기`} onClick={() => kick(id)}>연결 끊기</button>}
            {x.kicked && !x.left && <button className="btn small quiet" aria-label={`${label(id)} 끊기 취소`} onClick={() => update((d) => { delete d.devices?.[id]?.kicked; })}>취소</button>}
            {x.kicked && x.left && <button className="btn small quiet" aria-label={`${label(id)} 목록에서 지우기`} onClick={() => update((d) => { delete d.devices?.[id]; })}>목록에서 지우기</button>}
          </div>
        ))}
        {!list.length && <p className="small muted dev-row">확인하는 중…</p>}
      </div>
      <p className="tiny muted">새 버전 앱을 한 번 연 기기만 표시 · 접속 시각은 1시간 단위</p>
      <div className="row wrap" style={{ gap: 16 }}>
        <button className="link-btn small" onClick={() => { setWipe(false); setRot(true); }}>모두 끊고 코드 바꾸기</button>
        <button className="link-btn small" onClick={() => setPw(true)}>비밀번호 바꾸기</button>
      </div>
      {pw && <LockForm mode="set" onCancel={() => setPw(false)} onOk={() => { setPw(false); toast('비밀번호 변경됨'); }} />}
      {edit && (
        <Sheet title="기기 이름" onClose={() => setEdit(null)}>
          <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); const n = edit.name.trim(); update((d) => { const x = d.devices?.[edit.id]; if (x) { if (n) x.name = n; else delete x.name; } }); setEdit(null); }}>
            <label className="field">이름 (비우면 {deviceName(edit.id)})<input className="input" maxLength={20} value={edit.name} autoFocus onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <div className="row"><button className="btn" type="submit">저장</button></div>
          </form>
        </Sheet>
      )}
      {rot && (
        <Sheet title="모두 끊고 코드 바꾸기" onClose={() => setRot(false)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>이 기기만 유지, 나머지 전부 해제(목록에 없는 기기 포함). 옛 코드·QR 폐기.</p>
            <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} style={{ marginTop: 4 }} />
              <span style={{ flex: 1 }}><span className="strong">끊긴 기기에 저장된 기록도 지우기</span><br />
                <span className="small muted">그 기기에서 온라인으로 앱 실행 시 삭제 · 되돌리기 불가 · 미동기화 기록과 수정 요청 목록도 삭제</span></span>
            </label>
            <p className="small muted">PC 진도 확인·수정 요청 연결도 해제 · 변경 후 연결 정보를 Claude에 재전송 필요</p>
            <div className="row wrap">
              <button className="btn" disabled={busy} onClick={() => void rotate()}>{busy ? '바꾸는 중…' : '모두 끊고 바꾸기'}</button>
              <button className="btn quiet" disabled={busy} onClick={() => setRot(false)}>취소</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

type Confirm = { code: string; device?: string; fb?: FbConfig | null };

export function SyncSettings({ initialCode, initialFb }: { initialCode?: string | null; initialFb?: string | null }) {
  const s = useSync();
  const { state, toast } = useStore();
  useNow(s.enabled, 30_000);
  // 기기 관리 칸: 비밀번호를 넣어야 열리고, 5분 지나거나 화면을 벗어나면 다시 잠긴다
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!open) return;
    const lock = () => { setOpen(false); setShowAdd(false); };
    const t = window.setTimeout(lock, 300_000);
    const vis = () => { if (document.visibilityState === 'hidden') lock(); };
    document.addEventListener('visibilitychange', vis);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', vis); };
  }, [open]);
  const [input, setInput] = useState(initialCode ? prettyCode(normalizeCode(initialCode)) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editFb, setEditFb] = useState(false);
  const linkFb = initialFb ? unpackFb(initialFb) : null;

  const [scan, setScan] = useState(false);
  const errRef = useRef<HTMLParagraphElement>(null);
  const showErr = (m: string) => { setErr(m); setTimeout(() => errRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); };
  const check = async (raw: string, fbc: FbConfig | null = linkFb) => {
    const parsed = parseJoinInput(raw);
    const code = parsed.code;
    const fromLink = parsed.fb ? unpackFb(parsed.fb) : null;
    const cfgUse = fromLink ?? fbc;
    setErr(null);
    if (!isCodeShape(code)) { showErr('코드 24자리 필요(하이픈 제외) · 연결 링크도 가능'); return; }
    if (!cfgUse && !getFbConfig()) { showErr('Firebase 설정 없음 · 코드만으로 연결 불가 · QR 또는 연결 링크 사용'); return; }
    setBusy(true);
    try {
      const h = await peek(code, cfgUse);
      if (!h) showErr('데이터 없음 · 코드 확인');
      else setConfirm({ code, device: deviceName(h.device ?? null), fb: cfgUse });
    } catch (e) { showErr((e as Error).message); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (initialCode && !s.enabled) void check(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doJoin = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await join(confirm.code);
      setConfirm(null); setInput('');
      history.replaceState(null, '', '#/settings');
      toast('동기화 켜짐');
    } catch (e) { setErr((e as Error).message); setConfirm(null); }
    finally { setBusy(false); }
  };

  const doStart = async () => {
    setBusy(true); setErr(null);
    try { await startNew(); setShowAdd(true); toast('동기화 켜짐'); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  if (s.enabled && s.code) {
    return (
      <div className="card stack" style={{ gap: 12 }}>
        <p>
          <span className="strong">{syncLine(s)}</span>
          <span className="muted"> · 이 기기 {deviceName(s.device)}{s.remoteDevice && s.remoteDevice !== s.device ? ` · 마지막 변경 ${deviceName(s.remoteDevice)}` : ''}</span>
        </p>
        {s.error && <p className="small strong" role="alert">{s.error}</p>}
        
        {showAdd && (
          <div className="sync-add">
            <QR text={joinLink(s.code)} />
            <div className="stack" style={{ gap: 8, minWidth: 0 }}>
              <p className="small">다른 기기에서 QR 촬영 또는 <span className="strong">설정 → 기기 간 동기화</span>에 코드 입력</p>
              <p className="sync-code" aria-label="동기화 코드">{prettyCode(s.code)}</p>
              <p className="small muted">코드 공유 금지(데이터 열람·수정 가능)</p>
            </div>
          </div>
        )}
        {open && <Devices onRotated={() => setShowAdd(true)} />}
        {ask && <LockForm mode={state.deviceLock ? 'enter' : 'set'} onCancel={() => setAsk(false)} onOk={() => { setAsk(false); setOpen(true); }} />}
        <div className="row wrap">
          {!open && <button className="btn" onClick={() => setAsk(true)}>기기 관리</button>}
          {(open || showAdd) && <button className="btn" onClick={() => setShowAdd((v) => !v)} aria-expanded={showAdd}>{showAdd ? 'QR 닫기' : '다른 기기 추가'}</button>}
          {showAdd && <button className="btn ghost" onClick={() => copyText(joinLink(s.code!), toast, '연결 링크 복사됨')}>연결 링크 복사</button>}
          <button className="btn ghost" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>지금 동기화</button>
          {open && <button className="btn quiet" onClick={() => {
            if (window.confirm('이 기기 동기화 해제? 데이터는 유지')) void disconnect().then(() => toast('이 기기 동기화 해제됨'));
          }}>이 기기 연결 끊기</button>}
          {open && <button className="btn quiet" onClick={() => { setOpen(false); setShowAdd(false); }}>잠그기</button>}
        </div>
      </div>
    );
  }

  const configured = s.configured || !!linkFb;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return (
    <div className="card stack" style={{ gap: 16 }}>
      {s.error && <p className="small strong" role="alert">{s.error}</p>}
      
      {ios && !standalone && (
        <div className="ios-note small">
          <p className="strong">아이폰·아이패드: 홈 화면 앱에서 연결</p>
          <p>사파리와 저장 공간 별도 · 공유 → 홈 화면에 추가 → 앱 실행 → 설정 → QR 찍어서 연결</p>
        </div>
      )}
      <h3>다른 기기에서 이미 시작했다면</h3>
      <div className="row wrap">
        <button className="btn" type="button" disabled={busy} onClick={() => setScan(true)}><Icon name="camera" />QR 찍어서 연결</button>
      </div>
      <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void check(input); }}>
        <label className="field">또는 동기화 코드·연결 링크
          <input className="input sync-input" value={input} onChange={(e) => setInput(e.target.value)}
            placeholder="코드 24자리 또는 복사한 연결 링크" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        </label>
        <div className="row"><button className="btn ghost" disabled={busy || !input.trim()}>{busy ? '확인하는 중…' : '코드로 연결'}</button></div>
      </form>
      {err && <p ref={errRef} className="small strong sync-err" role="alert">{err}</p>}
      {scan && <QrScan onClose={() => setScan(false)} onResult={(t) => { setScan(false); setInput(t.includes('sync=') ? '' : t); void check(t); }} />}
      <h3 style={{ marginTop: 8 }}>처음 시작하는 기기라면</h3>
      {!configured || editFb ? (
        <FirebaseSetup onDone={() => setEditFb(false)} />
      ) : (
        <>
          <p className="small">Firebase 프로젝트 <span className="strong">{(linkFb ?? getFbConfig())?.projectId}</span> <button className="link-btn small" onClick={() => setEditFb(true)}>바꾸기</button></p>
          <div className="row wrap">
            <button className="btn ghost" disabled={busy} onClick={doStart}>{busy && !confirm ? '시작하는 중…' : '이 기기 데이터로 동기화 시작'}</button>
          </div>
        </>
      )}
      {confirm && (
        <Sheet title="이 기기 연결" onClose={() => setConfirm(null)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>이 기기 데이터를 {confirm.device || '다른 기기'} 데이터로 <span className="strong">교체</span></p>
            <p className="small muted">이 기기에만 있는 기록은 백업 먼저</p>
            <div className="row wrap">
              <button className="btn" disabled={busy} onClick={doJoin}>{busy ? '받는 중…' : '연결하고 데이터 받기'}</button>
              <button className="btn quiet" onClick={() => setConfirm(null)}>취소</button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

const EXAMPLE_CAL = {
  events: [
    { id: '애플-일정-고유ID', title: '치과', date: '2027-01-12', start: '15:00', end: '16:30', calendar: '개인', busy: true },
    { id: '애플-일정-고유ID-2', title: '가족 여행', date: '2027-01-23', endDate: '2027-01-24', calendar: '가족', busy: true },
  ],
  deleted: ['지운-일정-ID'],
};

export function aiGuide(fb: FbConfig, iid: string, appUrl: string): string {
  const url = `https://firestore.googleapis.com/v1/projects/${fb.projectId}/databases/(default)/documents/inbox/${iid}/items?key=${fb.apiKey}`;
  return `[Rime(겨울방학 공부 관리) 앱 — 일정·소식 보내는 법]
내 애플 캘린더 일정이 생기거나 바뀌거나 지워지면, 아래 주소로 바로 보내 줘. 앱이 받자마자 그 시간 공부를 다른 날로 옮겨서 계획을 다시 짜.

■ 방법 1: HTTP POST (가능하면 이걸로)
POST ${url}
Content-Type: application/json

{"fields":{
  "type":{"stringValue":"calendar"},
  "text":{"stringValue":"<아래 JSON을 한 줄 문자열로>"},
  "from":{"stringValue":"calendar-ai"},
  "status":{"stringValue":"new"},
  "at":{"stringValue":"<보낸 시각 ISO, 예: 2027-01-05T10:00:00+09:00>"}
}}

text에 넣을 JSON(type이 calendar일 때):
${JSON.stringify(EXAMPLE_CAL)}
- id: 애플 캘린더 일정의 고유 ID(같은 id로 다시 보내면 수정으로 처리)
- 날짜 YYYY-MM-DD, 시각 HH:MM(24시간). 종일 일정은 start/end를 빼고, 여러 날이면 endDate
- busy:false 면 달력에 표시만 하고 공부 계획은 안 바꿈
- 지운 일정은 deleted에 id
- 한 달치를 통째로 맞추고 싶으면 "range":{"from":"2027-01-01","to":"2027-01-31","calendar":"개인"} 를 넣으면 그 기간·캘린더 일정을 events로 교체
- 캘린더가 여러 개면 calendar에 이름을 꼭 넣어 줘(앱에서 따로 표시)

다른 종류(type):
- news: {"kind":"delivery|book|teacher|note","title":"IDEA 대수 교재 배송 출발","detail":"CJ대한통운 1234-5678"}
- todo: {"text":"교재 수령 확인","due":"2027-01-07","detail":"…"}
- progress: {"source":"megastudy","courses":[{"id":"jnb-master","doneLectures":30,"sitePercent":31}]}

■ 방법 2: POST를 못 하면 링크를 만들어서 나한테 줘(누르면 앱에서 확인하고 반영)
${appUrl}#/inbox?type=calendar&d=<위 JSON을 encodeURIComponent 한 값>`;
}

/** 설정: 바깥 연결(캘린더 AI·Claude가 보내는 일정·소식) */
export function ExternalSettings() {
  const s = useSync();
  const { state, update, toast } = useStore();
  const fb = getFbConfig();
  const mode = state.settings.inboxMode ?? 'auto';
  const appUrl = `${location.origin}${import.meta.env.BASE_URL}`;
  const guide = fb && s.inboxId ? aiGuide(fb, s.inboxId, appUrl) : null;
  return (
    <div className="card stack" style={{ gap: 14 }}>
      
      {!s.enabled ? (
        <p className="small"><span className="strong">기기 간 동기화</span> 켜기 필요(링크 방식은 가능)</p>
      ) : (
        <>
          <label className="field" style={{ maxWidth: 320 }}>들어온 변경은
            <select className="input" value={mode} onChange={(e) => update((d) => { d.settings.inboxMode = e.target.value as 'auto' | 'review'; })}>
              <option value="auto">바로 반영(계획도 자동으로 다시 짬)</option>
              <option value="review">내가 확인하고 반영</option>
            </select>
          </label>
          {s.pending.length > 0 && (
            <div className="card flush list">
              {s.pending.map((p) => (
                <div key={p.id} className="row small" style={{ padding: '10px 16px', gap: 8 }}>
                  <span className="strong">{p.type}</span>
                  <span className="muted ellipsis" style={{ flex: 1 }}>{(p.text ?? '').slice(0, 80)}</span>
                  <button className="btn small" onClick={() => void applyInboxDoc(p)}>반영</button>
                  <button className="btn small quiet" onClick={() => void applyInboxDoc(p, 'ignored')}>무시</button>
                </div>
              ))}
            </div>
          )}
          {guide && (
            <>
              <p className="small">안내문 전체를 캘린더 AI에 전달 <span className="muted">· 비밀 주소 포함, 공유 금지</span></p>
              <div className="row wrap">
                <button className="btn" onClick={() => copyText(guide, toast, '안내문 복사됨')}><Icon name="inbox" />AI에게 줄 안내문 복사</button>
              </div>
              <details><summary className="small strong">안내문 미리 보기</summary><pre className="code-block">{guide}</pre></details>
            </>
          )}
        </>
      )}
      <p className="tiny muted">최근 반영: {state.news.filter((n) => n.kind === 'calendar' || n.kind === 'progress').slice(-3).map((n) => n.title).join(' · ') || '없음'}</p>
    </div>
  );
}

/** #/inbox?type=calendar&d=… 링크로 들어온 항목 확인·반영 */
export function InboxImport({ params, go }: { params: URLSearchParams; go: (r: string) => void }) {
  const { update, today, toast } = useStore();
  const type = params.get('type') ?? 'calendar';
  const raw = params.get('d') ?? '';
  let preview: string | null = null;
  let error: string | null = null;
  let parsed: ReturnType<typeof parseInbox> | null = null;
  try {
    parsed = parseInbox(`link-${raw.length}-${raw.slice(0, 24)}`, type, raw);
    const p = parsed.payload as { events?: { title?: string; date?: string; start?: string }[]; title?: string; text?: string };
    preview = type === 'calendar'
      ? (p.events ?? []).map((e) => `${e.date} ${e.start ?? '종일'} ${e.title}`).join('\n') || '(일정 없음 · 삭제만)'
      : p.title ?? p.text ?? JSON.stringify(p);
  } catch (e) { error = (e as Error).message; }
  return (
    <div className="page fade-in">
      <div className="page-head"><div><h1>받은 항목</h1></div></div>
      <div className="card stack" style={{ gap: 14 }}>
        {error ? <p className="strong" role="alert">{error}</p> : <pre className="code-block">{preview}</pre>}
        <div className="row wrap">
          <button className="btn" disabled={!parsed || !!error} onClick={() => {
            try {
              let msg = '';
              update((d) => { msg = applyInboxItem(d, parsed!, today); });
              toast(msg || '반영됨');
              go('today');
            } catch (e) { toast((e as Error).message); }
          }}>반영하기</button>
          <button className="btn quiet" onClick={() => go('today')}>취소</button>
        </div>
      </div>
    </div>
  );
}
