// 고3 모의고사·모의평가·수능 출제 범위(EBSi 공식 안내). 시험마다 달라지는 건 확률과 통계뿐
import { useState } from 'react';
import { useStore } from '../store';
import { RANGES, RANGE_SAME, RANGE_URL } from '../data/admission28';
import { fmtMDW } from '../lib/date';
import { Seg } from './ui';

export function ExamRanges() {
  const { today } = useStore();
  const [at, setAt] = useState<string>((RANGES.find((r) => r.date >= today) ?? RANGES[RANGES.length - 1]).date);
  const r = RANGES.find((x) => x.date === at)!;
  return (
    <section className="section" aria-label="시험 출제 범위">
      <h2>시험 출제 범위</h2>
      <Seg value={at} onChange={setAt} label="시험" options={RANGES.map((x) => ({ value: x.date, label: x.name.replace('2028 ', '') }))} />
      <div className="card flush list">
        <div className="row small" style={{ padding: '14px 20px' }}><span className="strong">{fmtMDW(r.date)} {r.name}</span><span className="spacer" /><span className="muted">{r.by} 주관</span></div>
        {RANGE_SAME.map(([k, v]) => (
          <div key={k} className="row small" style={{ padding: '12px 20px', alignItems: 'flex-start' }}>
            <span className="strong" style={{ width: 72, flex: 'none' }}>{k}</span>
            <span style={{ minWidth: 0 }}>{k !== '수학' ? v : <>대수, 미적분Ⅰ 전 범위<br />확률과 통계 {r.stat}{r.added && <span className="muted" style={{ display: 'block' }}>새로 추가: {r.added}</span>}</>}</span>
          </div>
        ))}
      </div>
      <p className="tiny muted">범위는 누적 · 6월·8월 모평은 평가원 공고로 바뀔 수 있음 · 9월 모평은 2027년부터 8월로 이동 · <a className="link-btn small" href={RANGE_URL} target="_blank" rel="noreferrer">EBSi 공식 안내</a></p>
    </section>
  );
}
