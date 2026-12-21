import { useStore } from '../store';
import type { BookStatus } from '../types';

const STATUS: { value: BookStatus; label: string }[] = [
  { value: 'owned', label: '보유 · 도착' },
  { value: 'ordered', label: '구매 완료 · 배송 대기' },
  { value: 'cart', label: '장바구니 (미결제)' },
  { value: 'none', label: '아직 안 담음' },
  { value: 'deciding', label: '결정 대기' },
  { value: 'optional', label: '선택' },
];
const LABEL = Object.fromEntries(STATUS.map((s) => [s.value, s.label])) as Record<BookStatus, string>;

const toWon = (price: string) => {
  const n = Number(price.replace(/[^0-9]/g, ''));
  return Number.isFinite(n) && /^\d[\d,]*$/.test(price.trim()) ? n : 0;
};

export default function Books() {
  const { state, update } = useStore();
  const cart = state.books.filter((b) => b.status === 'cart');
  const cartSum = cart.reduce((s, b) => s + toWon(b.price), 0);
  const open = state.books.filter((b) => b.status !== 'owned').length;

  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>교재</h1>
          <p>상태를 바꾸면 바로 저장됩니다. 도착하면 "보유 · 도착"으로.</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p className="small muted">장바구니 결제 필요</p>
          <p className="display num" style={{ fontSize: 28 }}>{cartSum.toLocaleString('ko-KR')}원</p>
          <p className="tiny muted">{cart.length}권 · 아직 손에 없는 교재 {open}개</p>
        </div>
      </div>

      <div className="card flush list">
        {state.books.map((b) => (
          <div key={b.id} className="row wrap" style={{ padding: '14px 20px', gap: '8px 16px' }}>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <p className="strong" style={{ color: b.status === 'owned' ? 'var(--ink-56)' : undefined }}>{b.name}</p>
              <p className="small muted">{b.price === '–' ? '' : `${b.price}${/\d$/.test(b.price) ? '원' : ''}`}{b.note ? `${b.price === '–' ? '' : ' · '}${b.note}` : ''}</p>
            </div>
            <label className="sr-only" htmlFor={`book-${b.id}`}>{b.name} 상태</label>
            <select id={`book-${b.id}`} className="input" style={{ minWidth: 190, fontWeight: b.status === 'cart' || b.status === 'deciding' ? 600 : 400 }}
              value={b.status} onChange={(e) => update((d) => { const x = d.books.find((y) => y.id === b.id)!; x.status = e.target.value as BookStatus; })}>
              {STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        ))}
      </div>
      <p className="tiny muted">현재 상태: {Object.entries(state.books.reduce<Record<string, number>>((a, b) => ({ ...a, [b.status]: (a[b.status] ?? 0) + 1 }), {})).map(([k, n]) => `${LABEL[k as BookStatus]} ${n}`).join(' · ')}</p>
    </div>
  );
}
