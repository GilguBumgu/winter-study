// 앱 수정 요청: 여기 적으면 Claude가 정해진 시간마다 읽어서 앱을 고치고 새 버전을 올린다
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Icon } from './ui';
import { claudeLink, removeAppRequest, sendAppRequest, useSync, watchAppRequests, type RequestDoc } from '../lib/sync';

const STATUS: Record<string, string> = { new: '대기 중', working: '고치는 중', done: '반영됨', error: '못 했어요', applied: '반영됨', ignored: '보류' };

function when(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const h = d.getHours();
  return `${d.getMonth() + 1}/${d.getDate()} ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function RequestBox() {
  const s = useSync();
  const { toast } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<RequestDoc[] | null>(null);

  useEffect(() => {
    if (!s.enabled || !s.inboxId) return;
    let off = () => {};
    let alive = true;
    void watchAppRequests((xs) => { if (alive) setList(xs); }).then((u) => { if (alive) off = u; else u(); });
    return () => { alive = false; off(); };
  }, [s.enabled, s.inboxId]);

  if (!s.enabled) {
    return <div className="card"><p className="small muted">수정 요청은 기기 간 동기화가 켜져 있어야 보낼 수 있어요(같은 Firebase로 Claude에게 전달돼요). 아래에서 동기화를 먼저 켜 주세요.</p></div>;
  }
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await sendAppRequest(text); setText(''); toast('보냈어요. Claude가 확인하고 고쳐서 올리면 "새 소식"에 알려 드려요.'); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="card stack" style={{ gap: 14 }}>
      <p className="small muted">고치고 싶은 점을 그냥 말하듯 적어 주세요. Claude가 정해진 시간마다 확인해서 앱을 고치고 새 버전을 올려요. 다 되면 오늘 화면 "새 소식"에 알려 드려요.</p>
      <label className="field">무엇을 바꿀까요?
        <textarea className="input textarea" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 통합사회는 월·수에만 넣어 줘 / 오늘 화면에서 할 일을 맨 아래로" />
      </label>
      <div className="row wrap">
        <button className="btn" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? '보내는 중…' : '수정 요청 보내기'}</button>
        <button className="btn quiet" onClick={() => { const l = claudeLink(); if (!l) return; void navigator.clipboard?.writeText(l).then(() => toast('연결 정보를 복사했어요. Claude 채팅에 한 번 붙여 주세요.'), () => toast(l)); }}>
          <Icon name="inbox" />Claude 연결 정보 복사
        </button>
      </div>
      {list && list.length > 0 && (
        <div className="list small req-list">
          {list.map((r) => (
            <div key={r.id} className="req-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="req-text">{r.text}</p>
                <p className="tiny muted">{when(r.at)} 보냄{r.from ? ` · ${r.from}` : ''}{r.appliedAt && r.status !== 'new' ? ` · ${when(r.appliedAt)} ${STATUS[r.status] ?? r.status}` : ''}</p>
              </div>
              <span className={`req-status st-${r.status}`}>{STATUS[r.status] ?? r.status}</span>
              {(r.status === 'new' || r.status === 'done' || r.status === 'error') && (
                <button className="icon-btn" aria-label={r.status === 'new' ? '요청 취소' : '목록에서 지우기'} onClick={() => void removeAppRequest(r.id)}><Icon name="close" /></button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
