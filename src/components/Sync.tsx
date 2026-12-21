import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useStore, useNow } from '../store';
import { Sheet } from './ui';
import {
  deviceName, disconnect, isCodeShape, join, joinLink, normalizeCode, peek, prettyCode, startNew, syncNow, useSync,
  type SyncSnap,
} from '../lib/sync';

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

/** 사이드바 아래 한 줄 상태 */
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

type Confirm = { code: string; device?: string; updated?: string };

export function SyncSettings({ initialCode }: { initialCode?: string | null }) {
  const s = useSync();
  const { toast } = useStore();
  useNow(s.enabled, 30_000);
  const [input, setInput] = useState(initialCode ? prettyCode(normalizeCode(initialCode)) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const check = async (raw: string) => {
    const code = normalizeCode(raw);
    setErr(null);
    if (!isCodeShape(code)) { setErr('코드는 24자리예요(하이픈은 빼도 됩니다). 다시 확인해 주세요.'); return; }
    setBusy(true);
    try {
      const h = await peek(code);
      if (!h) setErr('이 코드로 저장된 데이터가 없어요. 코드를 다시 확인해 주세요.');
      else setConfirm({ code, device: deviceName(h.device ?? null), updated: h.updated_at });
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  // 링크(QR)로 들어오면 바로 확인 창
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

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(joinLink(s.code!)); toast('연결 링크를 복사했어요. 폰으로 보내서 열면 됩니다.'); }
    catch { toast('복사가 막혔어요. 코드를 직접 입력해 주세요.'); }
  };

  if (s.enabled && s.code) {
    return (
      <div className="card stack" style={{ gap: 12 }}>
        <p>
          <span className="strong">{syncLine(s)}</span>
          <span className="muted"> · 이 기기 {deviceName(s.device)}{s.remoteDevice && s.remoteDevice !== s.device ? ` · 마지막 변경 ${deviceName(s.remoteDevice)}` : ''}</span>
        </p>
        {s.error && <p className="small strong" role="alert">{s.error}</p>}
        <p className="small muted">체크·타이머·계획 변경이 1초 안에 서버에 올라가고, 다른 기기는 열려 있으면 바로, 아니면 앱을 열 때 받아요. 인터넷이 끊겨도 그대로 쓰면 되고, 다시 연결되면 자동으로 맞춥니다.</p>
        {showAdd && (
          <div className="sync-add">
            <QR text={joinLink(s.code)} />
            <div className="stack" style={{ gap: 8, minWidth: 0 }}>
              <p className="small">폰·PC 카메라로 QR을 찍거나, 그 기기의 <span className="strong">설정 → 기기 간 동기화</span>에 이 코드를 넣으세요.</p>
              <p className="sync-code" aria-label="동기화 코드">{prettyCode(s.code)}</p>
              <p className="small muted">코드는 비밀번호처럼 다뤄 주세요. 코드를 아는 사람은 이 데이터를 보고 고칠 수 있어요.</p>
            </div>
          </div>
        )}
        <div className="row wrap">
          <button className="btn" onClick={() => setShowAdd((v) => !v)} aria-expanded={showAdd}>{showAdd ? 'QR 닫기' : '다른 기기 추가'}</button>
          {showAdd && <button className="btn ghost" onClick={copyLink}>연결 링크 복사</button>}
          <button className="btn ghost" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>지금 동기화</button>
          <button className="btn quiet" onClick={() => {
            if (confirm2('이 기기만 동기화를 끕니다. 이 기기의 데이터와 다른 기기·서버 데이터는 그대로 남아요.')) { disconnect(); toast('이 기기의 동기화를 껐어요.'); }
          }}>이 기기 연결 끊기</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card stack" style={{ gap: 16 }}>
      <p className="small muted">아이패드·폰·PC가 같은 진도·계획·공부시간을 실시간으로 함께 씁니다. 처음 한 번, 데이터가 있는 기기에서 시작하고 다른 기기에서 QR이나 코드로 연결하세요.</p>
      <div className="row wrap">
        <button className="btn" disabled={busy} onClick={doStart}>{busy && !confirm ? '시작하는 중…' : '이 기기 데이터로 동기화 시작'}</button>
      </div>
      <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void check(input); }}>
        <label className="field">이미 시작한 기기가 있으면: 동기화 코드
          <input className="input sync-input" value={input} onChange={(e) => setInput(e.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        </label>
        <div className="row"><button className="btn ghost" disabled={busy || !input.trim()}>코드로 연결</button></div>
      </form>
      {err && <p className="small strong" role="alert">{err}</p>}
      {confirm && (
        <Sheet title="이 기기를 연결할까요?" onClose={() => setConfirm(null)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>이 기기의 지금 데이터가 {confirm.device || '다른 기기'}에서 {confirm.updated ? fmtWhen(confirm.updated) : ''} 저장한 데이터로 <span className="strong">바뀝니다.</span></p>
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

const confirm2 = (m: string) => window.confirm(m);
function fmtWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}에`;
}
