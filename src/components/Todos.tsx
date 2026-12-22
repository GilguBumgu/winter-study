// 오늘 화면의 '할 일': 추가·수정·삭제·완료
import { useState } from 'react';
import { useStore } from '../store';
import { Check, Icon, Sheet } from './ui';
import { diffDays, fmtMD, type ISODate } from '../lib/date';
import type { NewsItem, Todo } from '../types';

export function TodoSection() {
  const { state, update, today } = useStore();
  const [all, setAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [edit, setEdit] = useState<Todo | 'new' | null>(null);
  const open = state.todos.filter((t) => !t.done).sort((a, b) => (a.due ?? '9') < (b.due ?? '9') ? -1 : 1);
  const done = state.todos.filter((t) => t.done);
  const shown = all ? open : open.slice(0, 5);
  const row = (t: Todo) => {
    const left = t.due ? diffDays(today, t.due) : null;
    return (
      <div key={t.id} className="todo-row">
        <Check on={t.done} label={`${t.text} 완료`} onToggle={() => update((d) => { const x = d.todos.find((y) => y.id === t.id); if (x) x.done = !x.done; })} />
        <button className="todo-body" onClick={() => setEdit(t)} aria-label={`${t.text} 수정`}>
          <span className={`strong${t.done ? ' muted strike' : ''}`}>{t.text}</span>
          {(t.due || t.detail) && (
            <span className="small muted">
              {t.due && <span className={`num${left != null && left <= 3 && !t.done ? ' strong ink' : ''}`}>
                {fmtMD(t.due)}까지{t.done ? '' : left != null && left >= 0 ? ` · ${left === 0 ? '오늘' : `${left}일 남음`}` : ' · 지남'}
              </span>}
              {t.due && t.detail ? ' — ' : ''}{t.detail}
            </span>
          )}
        </button>
      </div>
    );
  };
  return (
    <section className="section" aria-label="할 일">
      <div className="section-head">
        <h2>할 일</h2>
        <div className="row" style={{ gap: 12 }}>
          <span className="muted small">{open.length}개 남음</span>
          <button className="btn small" onClick={() => setEdit('new')}><Icon name="plus" />추가</button>
        </div>
      </div>
      <div className="card flush list">
        {open.length === 0 && <p className="muted small" style={{ padding: '16px 20px' }}>남은 할 일이 없어요.</p>}
        {shown.map(row)}
        {showDone && done.map(row)}
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        {open.length > 5 && <button className="link-btn" onClick={() => setAll((v) => !v)}>{all ? '접기' : `${open.length - 5}개 더 보기`}</button>}
        {done.length > 0 && <button className="link-btn" style={{ color: 'var(--ink-56)' }} onClick={() => setShowDone((v) => !v)}>{showDone ? '끝낸 일 숨기기' : `끝낸 일 ${done.length}개`}</button>}
      </div>
      {edit && <TodoSheet todo={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onAdded={() => setAll(true)} />}
    </section>
  );
}

function TodoSheet({ todo, onClose, onAdded }: { todo: Todo | null; onClose: () => void; onAdded?: () => void }) {
  const { update, toast } = useStore();
  const [text, setText] = useState(todo?.text ?? '');
  const [due, setDue] = useState<ISODate>(todo?.due ?? '');
  const [detail, setDetail] = useState(todo?.detail ?? '');
  const save = () => {
    if (!text.trim()) { toast('할 일을 적어 주세요.'); return; }
    update((d) => {
      if (todo) {
        const x = d.todos.find((y) => y.id === todo.id);
        if (x) { x.text = text.trim(); x.due = due || undefined; x.detail = detail.trim() || undefined; }
      } else d.todos.push({ id: `t${Date.now()}`, text: text.trim(), due: due || undefined, detail: detail.trim() || undefined, done: false });
    });
    toast(todo ? '고쳤어요.' : '추가했어요.');
    if (!todo) onAdded?.(); // 새로 넣은 일이 '더 보기' 뒤에 숨지 않게
    onClose();
  };
  return (
    <Sheet title={todo ? '할 일 수정' : '할 일 추가'} onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">할 일<input className="input" value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="예: IDEA 대수 워크북 주문" /></label>
        <label className="field">마감일 (선택)<input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <label className="field">메모 (선택)<input className="input" value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
        <div className="row wrap">
          <button className="btn" type="submit">{todo ? '저장' : '추가'}</button>
          {todo && <button type="button" className="btn quiet" onClick={() => { update((d) => { d.todos = d.todos.filter((x) => x.id !== todo.id); }); toast('지웠어요.'); onClose(); }}><Icon name="trash" />삭제</button>}
        </div>
      </form>
    </Sheet>
  );
}

/** 설명에서 링크(주소)는 빼고 보여 줌 */
const plainDetail = (t: string) => t.replace(/\s*[·:-]?\s*https?:\/\/\S+/g, '').trim();

const NEWS_KIND: Record<NewsItem['kind'], string> = { delivery: '배송', book: '교재 입고', teacher: '선생님 소식', progress: '진도', calendar: '일정', note: '알림' };

/** 캘린더 AI·Claude가 보낸 소식(배송·입고·공지 등) */
export function NewsSection() {
  const { state, update } = useStore();
  const items = state.news.filter((n) => !n.read).sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!items.length) return null;
  return (
    <section className="section" aria-label="새 소식">
      <div className="section-head"><h2>새 소식</h2>
        <button className="link-btn" onClick={() => update((d) => { for (const n of d.news) n.read = true; })}>모두 읽음</button>
      </div>
      <div className="card flush list">
        {items.slice(0, 6).map((n) => (
          <div key={n.id} className="todo-row">
            <div className="todo-body static">
              <span className="small muted">{NEWS_KIND[n.kind]} · {n.at.slice(5, 10).replace('-', '/')}</span>
              <span className="strong">{n.title}</span>
              {n.detail && plainDetail(n.detail) && <span className="small muted">{plainDetail(n.detail)}</span>}
            </div>
            <button className="icon-btn" aria-label={`${n.title} 읽음`} onClick={() => update((d) => { const x = d.news.find((y) => y.id === n.id); if (x) x.read = true; })}><Icon name="close" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
