// 대학별 '상세 조사' 탭
import { useEffect, useState } from 'react';
import { loadInfo, loadInfoIndex, type InfoIndex, type UnivInfo } from '../lib/univinfo';

export function useInfoIndex(): InfoIndex {
  const [x, setX] = useState<InfoIndex>({});
  useEffect(() => { loadInfoIndex().then(setX, () => {}); }, []);
  return x;
}

export function UnivNotes({ u }: { u: string }) {
  const [d, setD] = useState<UnivInfo | null | undefined>(undefined);
  const [err, setErr] = useState(false);
  const load = () => { setErr(false); setD(undefined); loadInfo(u).then(setD, () => setErr(true)); };
  useEffect(load, [u]);
  if (err) return <div className="card row wrap"><p>자료 불러오기 실패 · 인터넷 확인</p><button className="btn small" onClick={load}>다시 불러오기</button></div>;
  if (d === undefined) return <div className="card" aria-busy="true"><p className="muted">자료 불러오는 중</p></div>;
  if (!d) return <div className="card"><p>조사 전</p><p className="small muted">매일 아침 순서대로 추가</p></div>;
  const old = (y?: number) => (y && y < 2028 ? <span className="small muted"> {y} 기준</span> : null);
  return (
    <>
      {d.sections.map((s) => (
        <div key={s.t} className="card">
          <h3>{s.t}</h3>
          <dl className="info-list">{s.items.map((i, n) => <div key={n}><dt>{i.k}</dt><dd>{i.v}{old(i.y)}</dd></div>)}</dl>
        </div>
      ))}
      {d.tables?.map((t) => (
        <details key={t.t} className="card flush info-table">
          <summary>{t.t}{old(t.y)}</summary>
          <div className="table-wrap"><table className="table cmp-table">
            <thead><tr>{t.cols.map((c, i) => <th key={c} className={i ? 'r' : undefined}>{c}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i} className={i ? 'r num' : 'lead'}>{c ?? '–'}</td>)}</tr>)}</tbody>
          </table></div>
          {t.note && <p className="small muted" style={{ padding: '12px 20px' }}>{t.note}</p>}
        </details>
      ))}
      <div className="small muted stack" style={{ gap: 4 }}>
        <p>확인 {d.checked}{d.todo?.length ? ` · 못 찾은 것: ${d.todo.join(', ')}` : ''}</p>
        {d.src.map((s) => <p key={s.url + s.label}><a className="link-btn small" href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.date && ` ${s.date}`}</p>)}
      </div>
    </>
  );
}
