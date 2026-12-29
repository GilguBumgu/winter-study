// 성적 화면: 대학 기준으로 본 내신(수시). 정시는 Jungsi.tsx
import { useState } from 'react';
import { useStore } from '../store';
import { Seg, Sheet } from './ui';
import { UNIVS, planUrl, type Univ } from '../data/univs';
import { minCheck, minText, recordResult, simulate31, type SusiResult } from '../lib/admission';
import type { MockScore, SchoolGrade } from '../types';

export const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
export const f2 = (n: number | null) => (n == null ? '–' : n.toFixed(2));
export const short = (n: string) => n.replace('한국외국어대학교', '한국외대').replace('대학교', '대');
export const Logo = ({ id }: { id: string }) => <span className="univ-logo"><img src={`${import.meta.env.BASE_URL}univs/${id}.webp`} alt="" loading="lazy" width={36} height={36} /></span>;
export const Plan = ({ u, page }: { u: { name: string; file?: string }; page: number | null }) => (
  <p className="small"><a className="link-btn small" href={planUrl(u)} target="_blank" rel="noreferrer">2028 시행계획 원문{page ? ` (${page}쪽)` : ''}</a></p>
);

/* ---------- 수시 ---------- */
type Sim = 'now' | '2' | '1';
export function SusiSection() {
  const { state } = useStore();
  const [sim, setSim] = useState<Sim>('now');
  const [open, setOpen] = useState<Univ | null>(null);
  const real = state.grades ?? [];
  if (!real.length) return (
    <section className="section" aria-label="수시"><h2>수시 · 대학 기준 내신</h2><div className="card"><p className="muted small">위 성적 칸에 내신을 넣으면 대학마다 다른 방식으로 다시 계산해 줘요.</p></div></section>
  );
  const done31 = real.some((g) => g.term === '3-1');
  const grades = sim === 'now' || done31 ? real : simulate31(real, Number(sim));
  const mock = [...(state.mocks ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <section className="section" aria-label="수시">
      <h2>수시 · 대학 기준 내신</h2>
      <p className="small muted">학생부교과 전형에서 실제로 들어가는 과목만 골라 다시 낸 평균 등급이에요. 최저는 {mock ? `${mock.name} 등급으로` : '모의고사를 넣으면'} 확인해요.</p>
      {!done31 && <Seg value={sim} onChange={setSim} label="3학년 1학기 가정" options={[{ value: 'now', label: '지금까지' }, { value: '2', label: '3-1 전부 2등급' }, { value: '1', label: '3-1 전부 1등급' }]} />}
      <div className="card flush univ-list">
        {UNIVS.map((u) => {
          const r = recordResult(u.susi, grades), m = u.susi.min && minCheck(u.susi.min, mock);
          return (
            <button key={u.id} className="univ-row" onClick={() => setOpen(u)}>
              <Logo id={u.id} />
              <span className="univ-main"><span className="strong">{short(u.name)}</span><span className="small muted">{u.susi.track}</span></span>
              <span className="univ-val"><span className="strong num">{f2(r.avg)}</span><span className="small muted">{!u.susi.min ? '최저 없음' : !m ? '최저 미확인' : m.ok ? '최저 충족' : '최저 부족'}</span></span>
            </button>
          );
        })}
      </div>
      {open && <SusiSheet u={open} grades={grades} mock={mock} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Counted({ r }: { r: SusiResult }) {
  const out = [...r.parts.flatMap((p) => p.out), ...r.none];
  return (
    <>
      {r.parts.map((p) => (
        <div key={p.part.label}>
          <p className="small strong">{p.part.label}{p.part.weight > 0 && p.part.weight < 100 ? ` · ${p.part.weight}%` : ''} <span className="muted num">평균 {f2(p.avg)} · {p.used.length}과목 {p.credits}학점</span></p>
          <ul className="univ-subj">
            {p.used.map((x) => <li key={x.g.id}><span>{x.g.subject}</span><span className="muted num">{x.g.credits}학점</span><span className="num">{x.byAch ? `성취도 ${x.g.achieve}` : `${f1(x.eff).replace('.0', '')}등급`}</span></li>)}
          </ul>
        </div>
      ))}
      {out.length > 0 && <details><summary className="small">빠진 과목 {out.length}개</summary><ul className="univ-subj">{out.map((x, i) => <li key={i}><span>{x.g.subject}</span><span className="muted">{x.why}</span></li>)}</ul></details>}
    </>
  );
}

function SusiSheet({ u, grades, mock, onClose }: { u: Univ; grades: SchoolGrade[]; mock?: MockScore; onClose: () => void }) {
  const r = recordResult(u.susi, grades), min = u.susi.min, m = min && minCheck(min, mock);
  return (
    <Sheet title={`${short(u.name)} 수시`} onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="kv-row">
          <div><p className="small muted">대학 기준 평균 등급</p><p className="display num" style={{ fontSize: 30 }}>{f2(r.avg)}</p>{r.score != null && u.susi.max && <p className="small muted num">교과 점수 {f1(r.score)} / {u.susi.max}</p>}</div>
          <div><p className="small muted">{u.susi.track}</p><p>{u.susi.mix}</p></div>
        </div>
        <div>
          <p className="small strong">{minText(min)}</p>
          {m && <p className="small muted">{m.picked.map((x) => `${x.label} ${x.grade}`).join(', ')}{min!.sum ? `, 합 ${m.sum}` : ''}. {m.ok ? '지금 등급이면 충족해요.' : m.histFail ? '한국사 등급이 모자라요.' : min!.sum ? `${m.sum - min!.sum}등급 더 올려야 해요.` : '아직 모자라요.'}</p>}
          {min?.note && <p className="small muted">{min.note}</p>}
        </div>
        <Counted r={r} />
        {u.susi.note && <p className="small muted">{u.susi.note}</p>}
        <Plan u={u} page={u.susi.page} />
      </div>
    </Sheet>
  );
}
