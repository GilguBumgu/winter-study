// 성적 화면 맨 위: 대학 자료가 언제 바뀌었는지. 누르면 최근 기록
import { useEffect, useState } from 'react';
import { loadUpdates, whenText, type UnivUpdate } from '../lib/univinfo';

export function UnivUpdated() {
  const [list, setList] = useState<UnivUpdate[]>([]);
  useEffect(() => {
    const load = () => { if (document.visibilityState === 'visible') loadUpdates().then(setList, () => {}); };
    load();
    document.addEventListener('visibilitychange', load); // 앱을 켜 둔 채 돌아와도 새로 확인
    return () => document.removeEventListener('visibilitychange', load);
  }, []);
  if (!list.length) return null;
  return (
    <details className="univ-updated">
      <summary className="small">대학 자료 업데이트 <span className="strong num">{whenText(list[0].at)}</span></summary>
      <div className="card">
        <dl className="info-list">
          {list.map((x) => <div key={x.at + x.t}><dt className="num">{whenText(x.at)}</dt><dd>{x.t}{x.u.length > 0 && <span className="small muted"> · {x.u.join(', ')}</span>}</dd></div>)}
        </dl>
      </div>
    </details>
  );
}
