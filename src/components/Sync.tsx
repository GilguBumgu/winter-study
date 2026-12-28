import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useStore, useNow } from '../store';
import { Icon, Sheet } from './ui';
import { QrScan } from './QrScan';
import {
  applyInboxDoc, deviceName, disconnect, isCodeShape, join, joinLink, normalizeCode, parseJoinInput, peek, prettyCode, refreshConfigured,
  startNew, syncNow, useSync, type SyncSnap,
} from '../lib/sync';
import { getFbConfig, parseFbConfig, setFbConfig, unpackFb, type FbConfig } from '../lib/fbconfig';
import { applyInboxItem, parseInbox } from '../lib/inbox';
import RULES from '../../firebase/firestore.rules?raw';

const ago = (ms: number) => {
  const s = Math.round((Date.now() - ms) / 1000);
  return s < 30 ? '방금' : s < 3600 ? `${Math.max(1, Math.round(s / 60))}분 전` : `${Math.round(s / 3600)}시간 전`;
};

export function syncLine(s: SyncSnap): string {
  if (!s.enabled) return '';
  switch (s.status) {
    case 'syncing': return '동기화 중…';
    case 'offline': return '오프라인 · 연결되면 자동으로 올려요';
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
  try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast('복사가 막혔어요. 길게 눌러 직접 복사해 주세요.'); }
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
        <button className="btn small quiet" onClick={() => copyText(RULES, toast, '보안 규칙을 복사했어요.')}>규칙 복사</button>
      </details>
      <label className="field">firebaseConfig 붙여 넣기
        <textarea className="input" style={{ minHeight: 120 }} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'const firebaseConfig = {\n  apiKey: "…",\n  authDomain: "….firebaseapp.com",\n  projectId: "…",\n  …\n};'} spellCheck={false} />
      </label>
      {text && <p className="small">{parsed ? `프로젝트 ${parsed.projectId} 확인됨` : 'apiKey와 projectId를 찾지 못했어요. 중괄호 { } 부분을 통째로 붙여 넣어 주세요.'}</p>}
      <div className="row"><button className="btn" disabled={!parsed} onClick={() => { setFbConfig(parsed); refreshConfigured(); toast('Firebase를 연결했어요.'); onDone?.(); }}>저장</button></div>
    </div>
  );
}

type Confirm = { code: string; device?: string; fb?: FbConfig | null };

export function SyncSettings({ initialCode, initialFb }: { initialCode?: string | null; initialFb?: string | null }) {
  const s = useSync();
  const { toast } = useStore();
  useNow(s.enabled, 30_000);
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
    if (!isCodeShape(code)) { showErr('코드는 24자리예요(하이픈은 빼도 됩니다). QR을 찍거나 연결 링크를 통째로 붙여 넣어도 돼요.'); return; }
    if (!cfgUse && !getFbConfig()) { showErr('이 기기엔 아직 Firebase 설정이 없어서 코드만으로는 연결이 안 돼요. "QR 찍어서 연결"을 누르거나, 아이패드에서 "연결 링크 복사"한 링크를 이 칸에 통째로 붙여 넣어 주세요.'); return; }
    setBusy(true);
    try {
      const h = await peek(code, cfgUse);
      if (!h) showErr('이 코드로 저장된 데이터가 없어요. 코드를 다시 확인해 주세요.');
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
      toast('동기화를 켰어요. 이제 다른 기기와 같은 데이터를 봐요.');
    } catch (e) { setErr((e as Error).message); setConfirm(null); }
    finally { setBusy(false); }
  };

  const doStart = async () => {
    setBusy(true); setErr(null);
    try { await startNew(); setShowAdd(true); toast('동기화를 켰어요. 다른 기기에서 QR을 찍어 연결하세요.'); }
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
        <p className="small muted">Firebase로 실시간 동기화 중이에요. 바꾸면 1초 안에 올라가고, 다른 기기는 열려 있으면 바로 바뀌어요. 인터넷이 끊겨도 그대로 쓰면 되고, 다시 연결되면 자동으로 맞춥니다.</p>
        {showAdd && (
          <div className="sync-add">
            <QR text={joinLink(s.code)} />
            <div className="stack" style={{ gap: 8, minWidth: 0 }}>
              <p className="small">폰·PC 카메라로 QR을 찍으면 Firebase 설정까지 한 번에 들어가요. 또는 그 기기의 <span className="strong">설정 → 기기 간 동기화</span>에 코드를 넣으세요.</p>
              <p className="sync-code" aria-label="동기화 코드">{prettyCode(s.code)}</p>
              <p className="small muted">코드는 비밀번호처럼 다뤄 주세요. 코드를 아는 사람은 이 데이터를 보고 고칠 수 있어요.</p>
            </div>
          </div>
        )}
        <div className="row wrap">
          <button className="btn" onClick={() => setShowAdd((v) => !v)} aria-expanded={showAdd}>{showAdd ? 'QR 닫기' : '다른 기기 추가'}</button>
          {showAdd && <button className="btn ghost" onClick={() => copyText(joinLink(s.code!), toast, '연결 링크를 복사했어요. 폰으로 보내서 열면 됩니다.')}>연결 링크 복사</button>}
          <button className="btn ghost" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>지금 동기화</button>
          <button className="btn quiet" onClick={() => {
            if (window.confirm('이 기기만 동기화를 끕니다. 이 기기의 데이터와 다른 기기·서버 데이터는 그대로 남아요.')) { disconnect(); toast('이 기기의 동기화를 껐어요.'); }
          }}>이 기기 연결 끊기</button>
        </div>
      </div>
    );
  }

  const configured = s.configured || !!linkFb;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return (
    <div className="card stack" style={{ gap: 16 }}>
      <p className="small muted">아이패드·폰·PC가 같은 진도·계획·공부시간을 실시간으로 함께 씁니다(Firebase). 데이터가 있는 기기에서 한 번 시작하고, 다른 기기는 QR로 연결하세요.</p>
      {ios && !standalone && (
        <div className="ios-note small">
          <p className="strong">아이폰·아이패드는 홈 화면 앱 안에서 연결하세요</p>
          <p>사파리와 홈 화면 앱은 저장 공간이 따로라, 사파리에서 연결해도 홈 화면 앱엔 남지 않아요. 공유 → 홈 화면에 추가 → 그 앱을 열고 설정 → "QR 찍어서 연결"을 눌러 주세요.</p>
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
        <Sheet title="이 기기를 연결할까요?" onClose={() => setConfirm(null)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>이 기기의 지금 데이터가 {confirm.device || '다른 기기'}에 저장된 데이터로 <span className="strong">바뀝니다.</span></p>
            <p className="small muted">이 기기에서만 따로 기록한 게 있으면, 먼저 설정 → 백업 내보내기로 저장해 두세요.</p>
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
      <p className="small muted">애플 캘린더를 볼 수 있는 다른 AI나 Claude가 일정 변경·배송·교재 입고·선생님 소식·진도를 이 앱으로 바로 보낼 수 있어요. 들어온 일정과 겹치는 공부는 자동으로 다른 날로 옮겨집니다.</p>
      {!s.enabled ? (
        <p className="small">위에서 <span className="strong">기기 간 동기화</span>를 먼저 켜면 보낼 주소가 생겨요. (링크 방식은 지금도 돼요: 아래 안내 참고)</p>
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
              <p className="small">아래 안내문을 통째로 복사해서 캘린더 AI에게 주세요. <span className="muted">주소에 이 앱 전용 비밀 경로가 들어 있으니 다른 데 공유하지 마세요.</span></p>
              <div className="row wrap">
                <button className="btn" onClick={() => copyText(guide, toast, '안내문을 복사했어요. 캘린더 AI에게 붙여 넣으세요.')}><Icon name="inbox" />AI에게 줄 안내문 복사</button>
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
      <div className="page-head"><div><h1>받은 항목</h1><p>캘린더 AI가 보낸 링크예요. 확인하고 반영하세요.</p></div></div>
      <div className="card stack" style={{ gap: 14 }}>
        {error ? <p className="strong" role="alert">{error}</p> : <pre className="code-block">{preview}</pre>}
        <div className="row wrap">
          <button className="btn" disabled={!parsed || !!error} onClick={() => {
            try {
              let msg = '';
              update((d) => { msg = applyInboxItem(d, parsed!, today); });
              toast(msg || '반영했어요.');
              go('today');
            } catch (e) { toast((e as Error).message); }
          }}>반영하기</button>
          <button className="btn quiet" onClick={() => go('today')}>취소</button>
        </div>
      </div>
    </div>
  );
}
