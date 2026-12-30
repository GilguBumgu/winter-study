import { useEffect, useRef, useState } from 'react';
import { draw } from '../lib/pdfbook';
import type { Seg } from '../lib/answers';

/** 답지 한 쪽(또는 해설 자리)을 폭에 맞춰 그린다 */
export function PdfView({ book, at, label, zoom = 1 }: { book: string; at: { p: number } & Partial<Seg>; label: string; zoom?: number }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0), [st, setSt] = useState<'wait' | 'ok' | 'fail'>('wait');
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { p, x0, x1, y0, y1 } = at;
  useEffect(() => {
    if (!w || !cv.current) return;
    setSt((s) => (s === 'ok' ? s : 'wait'));
    const d = draw(book, cv.current, { p, x0, x1, y0, y1 }, w * zoom);
    let live = true;
    d.done.then(() => live && setSt('ok'), (e) => { console.error('답지 그리기 실패', e); if (live) setSt('fail'); });
    return () => { live = false; d.cancel(); };
  }, [book, p, x0, x1, y0, y1, w, zoom]);
  return (
    <div ref={box} className={`paper${zoom > 1 ? ' scroll' : ''}`} aria-busy={st === 'wait'}>
      <canvas ref={cv} role="img" aria-label={label} style={{ width: `${zoom * 100}%`, display: st === 'fail' ? 'none' : undefined }} />
      {st === 'fail' && <p className="small" style={{ padding: 16, color: '#1d1d1f' }}>답지 열기 실패 · 답지 PDF 다시 넣기 필요</p>}
    </div>
  );
}
