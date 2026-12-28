// 성적 화면의 '성적 분석': 내신·모의고사 입력과 평균
import { useState } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet } from './ui';
import { fmtMD } from '../lib/date';
import { GROUPS, KINDS, MOCK_SUBJECTS, TERMS, avgGrade, guessGroup, guessKind, isCore, mergeGrades, mergeMocks, mocksByDate, parseGrades, parseMocks } from '../lib/grades';
import type { GradeGroup, MockScore, MockSubject, SchoolGrade, SubjectKind, Term } from '../types';

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const f2 = (n: number | null) => (n == null ? '–' : n.toFixed(2));
const ACH = ['A', 'B', 'C', 'D', 'E'] as const;

export function GradesSection() {
  const { state } = useStore();
  const [tab, setTab] = useState<'school' | 'mock'>('school');
  const [edit, setEdit] = useState<SchoolGrade | 'new' | null>(null);
  const [mock, setMock] = useState<MockScore | 'new' | null>(null);
  const [paste, setPaste] = useState(false);
  const [pasteMock, setPasteMock] = useState(false);
  const grades = state.grades ?? [];
  const mocks = mocksByDate(state.mocks ?? []);
  const terms = TERMS.filter((t) => grades.some((g) => g.term === t.id));
  return (
    <section className="section" aria-label="성적">
      <div className="section-head">
        <h2>성적</h2>
        <button className="btn small" onClick={() => (tab === 'school' ? setEdit('new') : setMock('new'))}><Icon name="plus" />{tab === 'school' ? '과목 추가' : '시험 추가'}</button>
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        <Seg value={tab} onChange={setTab} label="성적 종류" options={[{ value: 'school', label: '내신' }, { value: 'mock', label: '모의고사' }]} />
        <button className="link-btn small" onClick={() => (tab === 'school' ? setPaste(true) : setPasteMock(true))}>한 번에 붙여넣기</button>
      </div>

      {tab === 'school' && (grades.length === 0
        ? <div className="card"><p className="muted small">아직 넣은 내신이 없어요. 과목마다 학점과 등급을 넣으면 평균을 계산해 줘요.</p></div>
        : (
          <>
            <div className="card kv-row">
              <div>
                <p className="small muted">전체 평균 등급</p>
                <p className="display num" style={{ fontSize: 30 }}>{f2(avgGrade(grades))}</p>
                <p className="small muted">5등급제 · 학점 반영</p>
              </div>
              <div>
                <p className="small muted">국·수·영·사·과 평균</p>
                <p className="display num" style={{ fontSize: 30 }}>{f2(avgGrade(grades.filter(isCore)))}</p>
                <p className="small muted">등급 없는 과목은 빠져요</p>
              </div>
            </div>
            {terms.map((t) => {
              const list = grades.filter((g) => g.term === t.id);
              return (
                <div key={t.id} className="card flush" aria-label={t.label}>
                  <div className="row grade-head"><span className="strong">{t.label}</span><span className="spacer" /><span className="small muted num">평균 {f2(avgGrade(list))}</span></div>
                  {GROUPS.flatMap((gr) => list.filter((g) => g.group === gr.id)).map((g) => (
                    <button key={g.id} className="grade-row" onClick={() => setEdit(g)} aria-label={`${g.subject} 수정`}>
                      <span className="grade-name">{g.subject}</span>
                      <span className="small muted num">{g.credits}학점</span>
                      <span className="strong num grade-val">{g.grade != null ? `${g.grade}등급` : '–'}{g.achieve && <span className="muted"> {g.achieve}</span>}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </>
        ))}

      {tab === 'mock' && (mocks.length === 0
        ? <div className="card"><p className="muted small">아직 넣은 모의고사가 없어요. 본 과목만 골라서 넣어도 돼요.</p></div>
        : (
          <div className="card flush table-wrap">
            <table className="table">
              <thead><tr><th>시험</th>{MOCK_SUBJECTS.map((s) => <th key={s.id} className="r">{s.label}</th>)}</tr></thead>
              <tbody>
                {mocks.map((m) => (
                  <tr key={m.id}>
                    <td style={{ whiteSpace: 'nowrap' }}><button className="link-btn small" onClick={() => setMock(m)} aria-label={`${m.name} 수정`}>{m.name}</button><span className="tiny muted num"> {m.date.slice(2, 4)}년 {fmtMD(m.date)}</span></td>
                    {MOCK_SUBJECTS.map((s) => {
                      const v = m.scores[s.id];
                      return <td key={s.id} className="r num" style={{ whiteSpace: 'nowrap' }}>{v?.grade != null ? <span className="strong">{v.grade}등급</span> : v ? '' : <span className="muted">–</span>}{v?.raw != null && <span className="small muted"> {v.raw}점</span>}{v?.pct != null && <span className="small muted"> · 백 {Math.round(v.pct)}</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {edit && <GradeSheet grade={edit === 'new' ? null : edit} lastTerm={grades[grades.length - 1]?.term ?? '1-1'} onClose={() => setEdit(null)} />}
      {mock && <MockSheet mock={mock === 'new' ? null : mock} onClose={() => setMock(null)} />}
      {paste && <PasteSheet onClose={() => setPaste(false)} />}
      {pasteMock && <MockPasteSheet onClose={() => setPasteMock(false)} />}
    </section>
  );
}

function GradeSheet({ grade, lastTerm, onClose }: { grade: SchoolGrade | null; lastTerm: Term; onClose: () => void }) {
  const { state, update, toast } = useStore();
  const [term, setTerm] = useState<Term>(grade?.term ?? lastTerm);
  const [subject, setSubject] = useState(grade?.subject ?? '');
  const [group, setGroup] = useState<GradeGroup | ''>(grade?.group ?? '');
  const [kind, setKind] = useState<SubjectKind | ''>(grade?.kind ?? '');
  const [credits, setCredits] = useState(String(grade?.credits ?? 4));
  const [rank, setRank] = useState(grade?.grade != null ? String(grade.grade) : '');
  const [ach, setAch] = useState<string>(grade?.achieve ?? '');
  const save = (more: boolean) => {
    const name = subject.trim(); const cr = Number(credits);
    if (!name) { toast('과목 이름을 적어 주세요.'); return; }
    if (!(cr > 0 && cr <= 10)) { toast('학점은 1–10 사이로 넣어 주세요.'); return; }
    if (!rank && !ach) { toast('등급이나 성취도 중 하나는 골라 주세요.'); return; }
    if ((state.grades ?? []).some((g) => g.id !== grade?.id && g.term === term && g.subject === name)) { toast('이 학기에 같은 과목이 이미 있어요.'); return; }
    const v: SchoolGrade = {
      id: grade?.id ?? uid('g'), term, subject: name, group: group || guessGroup(name), credits: cr,
      ...(kind && kind !== guessKind(name) ? { kind } : {}),
      ...(rank ? { grade: Number(rank) } : {}), ...(ach ? { achieve: ach as SchoolGrade['achieve'] } : {}),
    };
    update((d) => {
      const xs = (d.grades ??= []);
      const i = xs.findIndex((g) => g.id === v.id);
      if (i >= 0) xs[i] = v; else xs.push(v);
    });
    toast(grade ? '고쳤어요.' : `${name} 추가했어요.`);
    if (more) { setSubject(''); setGroup(''); setKind(''); setRank(''); setAch(''); } else onClose();
  };
  return (
    <Sheet title={grade ? '내신 수정' : '내신 추가'} onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(!grade); }}>
        <label className="field">학기<select className="input" value={term} onChange={(e) => setTerm(e.target.value as Term)}>{TERMS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label className="field">과목<input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="예: 공통국어1" /></label>
        <div className="settings-grid">
          <label className="field">교과<select className="input" value={group || (subject.trim() ? guessGroup(subject) : 'etc')} onChange={(e) => setGroup(e.target.value as GradeGroup)}>{GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
          <label className="field">과목 종류<select className="input" value={kind || guessKind(subject)} onChange={(e) => setKind(e.target.value as SubjectKind)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
          <label className="field">학점<input className="input num" type="number" inputMode="decimal" step="any" value={credits} onChange={(e) => setCredits(e.target.value)} /></label>
          <label className="field">등급 (1–5)<select className="input" value={rank} onChange={(e) => setRank(e.target.value)}><option value="">없음</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}등급</option>)}</select></label>
          <label className="field">성취도 (선택)<select className="input" value={ach} onChange={(e) => setAch(e.target.value)}><option value="">없음</option>{ACH.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
        </div>
        <div className="row wrap">
          <button className="btn" type="submit">{grade ? '저장' : '저장하고 하나 더'}</button>
          {!grade && <button type="button" className="btn quiet" onClick={() => save(false)}>저장하고 닫기</button>}
          {grade && <button type="button" className="btn quiet" onClick={() => { update((d) => { d.grades = (d.grades ?? []).filter((g) => g.id !== grade.id); }); toast('지웠어요.'); onClose(); }}><Icon name="trash" />삭제</button>}
        </div>
      </form>
    </Sheet>
  );
}

function MockSheet({ mock, onClose }: { mock: MockScore | null; onClose: () => void }) {
  const { update, toast, today } = useStore();
  const [name, setName] = useState(mock?.name ?? '');
  const [date, setDate] = useState(mock?.date ?? today);
  const [val, setVal] = useState<Record<string, { raw: string; grade: string; pct: string }>>(() =>
    Object.fromEntries(MOCK_SUBJECTS.map((s) => [s.id, { raw: String(mock?.scores[s.id]?.raw ?? ''), grade: String(mock?.scores[s.id]?.grade ?? ''), pct: String(mock?.scores[s.id]?.pct ?? '') }])));
  const save = () => {
    if (!name.trim() || !date) { toast('시험 이름과 날짜를 적어 주세요.'); return; }
    const scores: MockScore['scores'] = {};
    for (const s of MOCK_SUBJECTS) {
      const { raw, grade, pct } = val[s.id];
      if (raw === '' && grade === '' && pct === '') continue;
      const r = Number(raw);
      if (raw !== '' && !(r >= 0 && r <= s.max)) { toast(`${s.label} 원점수는 0–${s.max}점이에요.`); return; }
      const p = Number(pct);
      if (pct !== '' && !(p >= 0 && p <= 100)) { toast(`${s.label} 백분위는 0–100이에요.`); return; }
      scores[s.id as MockSubject] = { ...(raw !== '' ? { raw: r } : {}), ...(grade !== '' ? { grade: Number(grade) } : {}), ...(pct !== '' ? { pct: p } : {}) };
    }
    if (!Object.keys(scores).length) { toast('한 과목 이상 넣어 주세요.'); return; }
    const v: MockScore = { id: mock?.id ?? uid('m'), name: name.trim(), date, scores };
    update((d) => {
      const xs = (d.mocks ??= []);
      const i = xs.findIndex((m) => m.id === v.id);
      if (i >= 0) xs[i] = v; else xs.push(v);
    });
    toast(mock ? '고쳤어요.' : '추가했어요.'); onClose();
  };
  const set = (id: string, k: 'raw' | 'grade' | 'pct', x: string) => setVal((v) => ({ ...v, [id]: { ...v[id], [k]: x } }));
  return (
    <Sheet title={mock ? '모의고사 수정' : '모의고사 추가'} onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">시험 이름<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 고2 10월 학평" /></label>
        <label className="field">날짜<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="stack" style={{ gap: 8 }}>
          {MOCK_SUBJECTS.map((s) => (
            <div key={s.id} className="mock-row">
              <span className="small">{s.label}</span>
              <input className="input num" type="number" inputMode="numeric" min={0} max={s.max} aria-label={`${s.label} 원점수`} placeholder={`${s.max}점 만점`} value={val[s.id].raw} onChange={(e) => set(s.id, 'raw', e.target.value)} />
              <select className="input" aria-label={`${s.label} 등급`} value={val[s.id].grade} onChange={(e) => set(s.id, 'grade', e.target.value)}><option value="">등급</option>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}등급</option>)}</select>
              {s.id === 'eng' || s.id === 'hist' ? <span className="tiny muted">등급만</span> : <input className="input num" type="number" inputMode="decimal" step="any" min={0} max={100} aria-label={`${s.label} 백분위`} placeholder="백분위" value={val[s.id].pct} onChange={(e) => set(s.id, 'pct', e.target.value)} />}
            </div>
          ))}
        </div>
        <div className="row wrap">
          <button className="btn" type="submit">저장</button>
          {mock && <button type="button" className="btn quiet" onClick={() => { update((d) => { d.mocks = (d.mocks ?? []).filter((m) => m.id !== mock.id); }); toast('지웠어요.'); onClose(); }}><Icon name="trash" />삭제</button>}
        </div>
      </form>
    </Sheet>
  );
}

function PasteSheet({ onClose }: { onClose: () => void }) {
  const { update, toast } = useStore();
  const [text, setText] = useState('');
  const r = parseGrades(text);
  const save = () => {
    if (!r.ok.length || r.bad.length) return;
    update((d) => { d.grades = mergeGrades(d.grades ?? [], r.ok, () => uid('g')); });
    toast(`${r.ok.length}과목 넣었어요.`); onClose();
  };
  return (
    <Sheet title="내신 한 번에 붙여넣기" onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="small muted">한 줄에 한 과목씩 학기, 과목, 학점, 등급, 성취도 순서로 넣어요. 등급이 없는 과목은 -로 적어요. 같은 학기의 같은 과목은 새 값으로 바뀌어요.</p>
        <label className="field">성적<textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={'1-1, 공통국어1, 4, 2, A\n1-1, 체육1, 2, -, A'} /></label>
        {text.trim() && <p className="small" role="status">{r.bad.length ? `${r.bad[0].line}번째 줄을 읽지 못했어요: ${r.bad[0].text}` : `${r.ok.length}과목을 읽었어요.`}</p>}
        <div className="row wrap"><button className="btn" type="submit" disabled={!r.ok.length || r.bad.length > 0}>넣기</button></div>
      </form>
    </Sheet>
  );
}

function MockPasteSheet({ onClose }: { onClose: () => void }) {
  const { update, toast } = useStore();
  const [text, setText] = useState('');
  const r = parseMocks(text);
  const save = () => {
    if (!r.ok.length || r.bad.length) return;
    update((d) => { d.mocks = mergeMocks(d.mocks ?? [], r.ok, () => uid('m')); });
    toast(`시험 ${r.ok.length}개 넣었어요.`); onClose();
  };
  return (
    <Sheet title="모의고사 한 번에 붙여넣기" onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="small muted">한 줄에 시험 하나씩 날짜, 이름을 적고 과목마다 원점수, 등급, 백분위를 띄어서 넣어요. 모르는 값은 -로 적어요. 같은 날짜의 시험은 새 값으로 바뀌어요.</p>
        <label className="field">성적<textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={'2026-03-26, 고2 3월, 국 90 1 97, 수 88 1 96, 영 92 1'} /></label>
        {text.trim() && <p className="small" role="status">{r.bad.length ? `${r.bad[0].line}번째 줄을 읽지 못했어요: ${r.bad[0].text}` : `시험 ${r.ok.length}개를 읽었어요.`}</p>}
        <div className="row wrap"><button className="btn" type="submit" disabled={!r.ok.length || r.bad.length > 0}>넣기</button></div>
      </form>
    </Sheet>
  );
}
