import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { Icon, Seg, Sheet } from '../components/ui';
import { PdfView } from '../components/PdfView';
import { isNoteView, MARK_MENU, MARK_SUBJECTS, markMenu, markSubject } from '../lib/marksubject';
import { isNote, noteInfo, noteScore } from '../lib/notebook';
import { gradeGroup, isMarked, manualGroup, markPlan, targets, UNKNOWN, type Answer, type AnswerGroup, type MarkRec } from '../lib/answers';
import { MAX_SHARE, dropShared, runBookSync, useBookSync, type SyncCtx } from '../lib/booksync';
import { getFbConfig } from '../lib/fbconfig';
import { useSync } from '../lib/sync';
import { importBook, listBooks, saveBook, type BookFile } from '../lib/pdfbook';
import type { SubjectId } from '../types';

type Go = (r: string) => void;
const CIRCLED = '①②③④⑤';
const show = (q: Answer, v: string) => (v === UNKNOWN ? '모름' : q.kind === 'choice' ? [...v].map((c) => CIRCLED[Number(c) - 1] ?? c).join('') : v);
const subjectOf = (b: BookFile): SubjectId => b.subject ?? (b.id === 'jnb' ? 'sci' : 'math');
const kindName = (g: AnswerGroup) => (g.kind === 'ex' ? '예제 밑 문제' : g.sub);
const place = (g: AnswerGroup) => {
  const q = targets(g);
  return [g.pages ? `${g.part} ${g.pages}쪽` : g.part, g.pages || q.length < 2 ? null : `${q[0].no}–${q[q.length - 1].no}번`, `${q.length}문항`].filter(Boolean).join(' · ');
};
const nameOf = (g: AnswerGroup) => [g.title, kindName(g)].filter(Boolean).join(' · ');
const url = (s: string, b: string, x: Record<string, string | number> = {}) => `mark?${new URLSearchParams({ ...(isNote(b) ? { v: 'note' } : {}), s, b, ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, String(v)])) })}`;

export default function Mark({ params, go }: { params: URLSearchParams; go: Go }) {
  const subject = markSubject(params);
  const [books, setBooks] = useState<BookFile[] | null>(null), [fail, setFail] = useState(false);
  const refresh = useCallback(() => listBooks().then(setBooks, (e) => { console.error(e); setFail(true); setBooks([]); }), []);
  const { state, update } = useStore(), sync = useSync(), bs = useBookSync();
  useEffect(() => { void refresh(); }, [refresh, bs.rev]);
  // 연결된 기기와 답지 맞추기: 없는 건 받고, 여기만 있는 건 올린다
  const live = useRef(subject);
  live.current = subject;
  const ctx = useMemo(() => ({ update, subject: () => live.current }), [update]);
  const roots = JSON.stringify(Object.values(state.markFiles ?? {}).map((f) => [f.root, f.gone])), ready = sync.enabled && sync.status === 'ok';
  useEffect(() => { if (ready) void runBookSync(ctx); }, [ready, roots, ctx]);
  const note = isNoteView(params);
  const round = (b: BookFile) => noteInfo(b.groups)?.round ?? 0;
  const mine = (books ?? []).filter((b) => isNote(b.id) === note && subjectOf(b) === subject).sort((a, b) => (note ? round(b) - round(a) : 0));
  // 오답은 아직 다 안 채점한 회차 중 가장 앞, 다 했으면 최근 회차. 한 번 고른 회차는 채점이 끝나도 붙잡아 둔다
  const todo = note ? [...mine].reverse().find((b) => b.groups[0] && !isMarked(b.groups[0], state.marks?.[b.id]?.[b.groups[0].id])) : undefined;
  const [stay, setStay] = useState<string | null>(null);
  const book = mine.find((b) => b.id === params.get('b')) ?? mine.find((b) => b.id === stay) ?? todo ?? mine[0];
  const noteId = note ? book?.id : undefined;
  useEffect(() => { if (noteId) setStay(noteId); }, [noteId]);
  const page = Number(params.get('p')) || 0;

  return (
    <div className="page fade-in">
      <div className="page-head"><h1>채점 · 해설</h1></div>
      <div className="mark-subj"><Seg label="채점 메뉴" value={markMenu(params)} onChange={(v) => go(MARK_MENU.find((m) => m.value === v)!.to)} options={MARK_MENU} /></div>
      {note && !page && <Seg label="오답노트 과목" value={subject} onChange={(v) => go(`mark?v=note&s=${v}`)} options={MARK_SUBJECTS} />}
      {fail && <p className="bad small">이 브라우저에서 답지 보관 불가 · 비공개 창이면 일반 창으로 열기</p>}
      {!note && mine.length > 1 && !page && <Seg label="교재" value={book.id} onChange={(b) => go(url(subject, b))} options={mine.map((b) => ({ value: b.id, label: b.name.replace(/^킥오프 /, '') }))} />}
      {book && page > 0
        ? <Reader book={book} page={page} onPage={(p) => go(url(subject, book.id, { p, ...(params.get('g') ? { g: params.get('g')! } : {}) }))} onBack={() => go(url(subject, book.id, params.get('g') ? { g: params.get('g')! } : {}))} />
        : book && <BookView key={book.id} book={book} subject={subject} g={params.get('g')} go={go} refresh={refresh} />}
      {note && books && !book && <div className="card"><p className="strong">아직 넣은 회차 없음</p></div>}
      {note && !page && mine.length > 1 && (
        <section className="section" aria-label="다른 회차">
          <h2>다른 회차</h2>
          <div className="card flush list">{mine.filter((b) => b.id !== book?.id).map((b) => <NoteRow key={b.id} book={b} rec={state.marks?.[b.id]?.note} onOpen={() => go(url(subject, b.id))} />)}</div>
        </section>
      )}
      {books && !page && <Files note={note} subject={subject} books={mine} ctx={ctx} onAdded={(b) => { void refresh().then(() => runBookSync(ctx)); go(url(subjectOf(b), b.id)); }} refresh={refresh} />}
    </div>
  );
}

/* ───── 답지 넣기 · 관리 ───── */
function Files({ note, subject, books, refresh, onAdded, ctx }: { note: boolean; subject: SubjectId; books: BookFile[]; ctx: SyncCtx; refresh: () => Promise<void>; onAdded: (b: BookFile) => void }) {
  const { state, toast } = useStore(), sync = useSync(), bs = useBookSync();
  const coming = Object.entries(state.markFiles ?? {}).filter(([id, f]) => !f.gone && isNote(id) === note && f.subject === subject && !books.some((b) => b.id === id));
  const link = (id: string, size = 0) => (bs.busy?.id === id ? bs.busy.text : bs.errors[id] ? `연동 실패 · ${bs.errors[id]}` : !sync.enabled ? '이 기기에만 있음' : state.markFiles?.[id] && !state.markFiles[id].gone ? '모든 기기에 연동됨' : size > MAX_SHARE ? '150MB 초과 · 이 기기에만 있음' : '연동 대기');
  const input = useRef<HTMLInputElement>(null), stop = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string[]>([]), [del, setDel] = useState<string | null>(null);
  const ready = sync.enabled && sync.status === 'ok';
  useEffect(() => () => stop.current?.abort(), []);

  const add = async (files: File[]) => {
    if (!files.length) return;
    const bad: string[] = [], done: BookFile[] = [];
    stop.current = new AbortController();
    setErr([]);
    for (const [i, f] of files.entries()) {
      const at = files.length > 1 ? `${i + 1}/${files.length} · ` : '';
      setBusy(`${at}${f.name} 여는 중`);
      try {
        const b = await importBook(f, (n, t) => setBusy(`${at}${n}/${t}쪽 읽는 중`), subject, stop.current.signal);
        done.push(b);
      } catch (e) {
        if ((e as Error).name === 'AbortError') break;
        console.error(e);
        bad.push(`${f.name} · ${(e as Error).name === 'QuotaExceededError' ? '기기 저장 공간 부족' : (e as Error).name === 'PasswordException' ? '암호 걸린 PDF' : 'PDF로 열 수 없음'}`);
      }
    }
    setBusy(null); setErr(bad);
    await refresh();
    if (done.length) { toast(`답지 ${done.length}개 넣음`); onAdded(done[0]); }
  };

  return (
    <section className="section" aria-label="답지 파일">
      <h2>{note ? '오답 해설 PDF' : '답지 PDF'}</h2>
      <div className="card stack">
        {books.map((b) => (
          <div key={b.id} className="row wrap" style={{ gap: '4px 12px' }}>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <p className="strong">{b.name}</p>
              <p className="small muted num">{b.pages}쪽 · {Math.max(1, Math.round(b.size / 1048576))}MB · {b.groups.reduce((s, g) => s + g.items.length, 0).toLocaleString('ko-KR')}문항</p>
              <p className={`small num ${bs.errors[b.id] && bs.busy?.id !== b.id ? 'bad' : 'muted'}`} role="status">{link(b.id, b.size)}</p>
            </div>
            {del === b.id
              ? <><button className="btn small quiet" onClick={() => setDel(null)}>취소</button><button className="btn small" onClick={() => void dropShared(b.id, ctx).then(refresh).then(() => { setDel(null); toast('답지 뺌 · 채점 기록은 유지'); })}>{state.markFiles?.[b.id] && !state.markFiles[b.id].gone ? '모든 기기에서 빼기' : '빼기'}</button></>
              : <button className="icon-btn" aria-label={`${b.name} 답지 빼기`} onClick={() => setDel(b.id)}><Icon name="trash" /></button>}
          </div>
        ))}
        {coming.map(([id, f]) => (
          <div key={id}><p className="strong">{f.name}</p><p className={`small num ${bs.errors[id] && bs.busy?.id !== id ? 'bad' : 'muted'}`} role="status">{bs.busy?.id === id ? bs.busy.text : bs.errors[id] ? link(id) : sync.enabled ? '받기 대기' : '동기화 꺼짐 · 켜면 받음'}</p></div>
        ))}
        {ready && Object.keys(bs.errors).length > 0 && <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => void runBookSync(ctx)}>연동 다시 시도</button>}
        <p className="small muted">{sync.enabled ? '한 기기에 넣으면 연결된 기기에 자동 연동 · 내 Firebase에만 보관' : '동기화 꺼짐 · 설정에서 켜면 다른 기기에 자동 연동'}</p>
        {err.map((e) => <p key={e} className="small bad">{e}</p>)}
        <div className="row wrap">
          <button className="btn small" disabled={!!busy} onClick={() => input.current?.click()}><Icon name="plus" />{note ? '오답 해설 PDF 넣기' : '답지 PDF 넣기'}</button>
          {busy && <><p className="small num" role="status" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{busy}</p><button className="link-btn small" onClick={() => stop.current?.abort()}>멈추기</button></>}
        </div>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="답지 PDF 선택" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void add(f); }} />
      </div>
    </section>
  );
}

/* ───── 교재 하나: 지금 차례 → 다음 순서 → 끝난 것 ───── */
function BookView({ book, subject, g, go, refresh }: { book: BookFile; subject: SubjectId; g: string | null; go: Go; refresh: () => Promise<void> }) {
  const { state, update, toast } = useStore();
  const recs = state.marks?.[book.id];
  const plan = useMemo(() => markPlan(book.id, book.groups, recs, state.markFrom?.[book.id]), [book, recs, state.markFrom]);
  // 채점을 마치면 차례가 넘어가지만, '다음'을 누를 때까지 결과 화면을 붙잡아 둔다
  const [hold, setHold] = useState<string | null>(null);
  const [more, setMore] = useState(false), [old, setOld] = useState(false), [rep, setRep] = useState(false);
  const cur = book.groups.find((x) => x.id === (g ?? hold)) ?? plan.now ?? (isNote(book.id) ? book.groups[0] : undefined);
  const upcoming = [plan.now, ...plan.next].filter((x): x is AnswerGroup => !!x && x.id !== cur?.id);
  const checks = book.groups.filter((x) => x.kind === 'check' && x.id !== cur?.id), again = book.groups.filter((x) => x.kind === 'again' && x.id !== cur?.id);
  const open = (x: AnswerGroup) => { setHold(null); go(url(subject, book.id, { g: x.id })); };
  const next = () => {
    if (cur && !isMarked(cur, recs?.[cur.id]) && recs?.[cur.id]) update((d) => { d.marks![book.id][cur.id].done = true; });
    setHold(null);
    if (g) go(url(subject, book.id)); else window.scrollTo({ top: 0 });
  };
  const row = (x: AnswerGroup) => {
    const r = recs?.[x.id];
    return (
      <button key={x.id} className="mark-list" onClick={() => open(x)}>
        <span style={{ flex: 1, minWidth: 0 }}><span className="strong" style={{ display: 'block' }}>{nameOf(x)}</span><span className="small muted num">{place(x)}</span></span>
        <span className="small num">{r ? (r.wrong.length ? <span className="bad">틀림 {r.wrong.length}</span> : isMarked(x, r) ? '모두 맞음' : `${Object.keys(r.mine).length}개 채점`) : ''}</span>
        <Icon name="chev-r" />
      </button>
    );
  };
  const done = plan.done.filter((x) => x.id !== cur?.id).reverse();

  if (!book.groups.length) return <><NoIndex book={book} refresh={refresh} /><button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={() => go(url(subject, book.id, { p: 1 }))}><Icon name="book" />답지 열기</button></>;
  return (
    <>
      {book.guess && <p className="small muted">처음 보는 답지 · 번호와 정답 자동 추정 · 첫 채점은 해설과 대조 필요</p>}
      {book.guess && <AskRule book={book} />}
      {cur
        ? <Sheetlet key={cur.id} book={book} g={cur} rec={recs?.[cur.id]} next={upcoming[0]} now={cur.id === plan.now?.id && !recs?.[cur.id]} onGraded={() => { if (!g) setHold(cur.id); }} onNext={next}
            openBook={() => go(url(subject, book.id, { g: cur.id, p: cur.items[0]?.segs[0]?.p ?? 1 }))}
            startHere={() => { update((d) => { (d.markFrom ??= {})[book.id] = cur.id; }); toast('여기부터 채점'); }} canStart={plan.done.includes(cur) && !recs?.[cur.id]} />
        : <div className="card"><p className="strong">모두 채점함</p></div>}
      {book.groups[0].id.startsWith('m-') && <NoIndex book={book} refresh={refresh} />}
      {upcoming.length > 0 && (
        <section className="section" aria-label="다음 순서">
          <h2>다음 순서</h2>
          <div className="card flush list">{upcoming.slice(0, more ? undefined : 3).map(row)}</div>
          {upcoming.length > 3 && <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setMore((v) => !v)}>{more ? '접기' : `남은 순서 ${upcoming.length}개 모두 보기`}</button>}
        </section>
      )}
      {again.length > 0 && (
        <section className="section" aria-label="책에 다시 실린 문제">
          <button className="link-btn" style={{ alignSelf: 'flex-start' }} aria-expanded={rep} onClick={() => setRep((v) => !v)}>{rep ? '접기' : `지문별로 다시 풀기 ${again.length}개`}</button>
          {rep && <div className="card flush list">{again.map(row)}</div>}
        </section>
      )}
      {(done.length > 0 || checks.length > 0) && (
        <section className="section" aria-label="채점 완료">
          <button className="link-btn" style={{ alignSelf: 'flex-start' }} aria-expanded={old} onClick={() => setOld((v) => !v)}>{old ? '접기' : `채점 완료 ${done.length}개${checks.length ? ` · 개념 Check ${checks.length}개` : ''}`}</button>
          {old && <div className="card flush list">{done.map(row)}{checks.map(row)}</div>}
        </section>
      )}
    </>
  );
}

/** 오답노트의 다른 회차 한 줄 */
function NoteRow({ book, rec, onOpen }: { book: BookFile; rec?: MarkRec; onOpen: () => void }) {
  const g = book.groups[0], s = g && rec ? noteScore(g, rec.mine, rec.wrong) : null;
  return (
    <button className="mark-list" onClick={onOpen}>
      <span style={{ flex: 1, minWidth: 0 }}><span className="strong" style={{ display: 'block' }}>{book.name}</span><span className="small muted num">{g?.items.length ?? 0}문항</span></span>
      <span className="small num">{s ? `${s.got}/${s.full}점 · 틀림 ${rec!.wrong.length}` : <span className="muted">채점 전</span>}</span>
      <Icon name="chev-r" />
    </button>
  );
}

/* ───── 채점판 ───── */
const draftKey = (b: string, g: string) => `rime:mark:${b}:${g}`;
const readDraft = (k: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { return {}; } };

function Sheetlet({ book, g, rec, next, now, onGraded, onNext, openBook, startHere, canStart }: {
  book: BookFile; g: AnswerGroup; rec?: MarkRec; next?: AnswerGroup; now: boolean; onGraded: () => void; onNext: () => void; openBook: () => void; startHere: () => void; canStart: boolean;
}) {
  const { update } = useStore();
  const k = draftKey(book.id, g.id);
  const [draft, setDraft] = useState(() => readDraft(k));
  const [all, setAll] = useState(false), [retry, setRetry] = useState(false), [only, setOnly] = useState(false), [sol, setSol] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const base = targets(g), items = all ? g.items : base;
  useEffect(() => { try { if (Object.keys(draft).length) localStorage.setItem(k, JSON.stringify(draft)); else localStorage.removeItem(k); } catch { /* 공간 부족 */ } }, [draft, k]);

  const locked = (q: Answer) => !!rec && q.no in rec.mine && !(retry && rec.wrong.includes(q.no));
  const val = (q: Answer) => (locked(q) ? rec!.mine[q.no] : draft[q.no] ?? '');
  const set = (q: Answer, v: string) => setDraft((d) => { const n = { ...d }; if (v) n[q.no] = v; else delete n[q.no]; return n; });
  const save = (r: MarkRec) => update((d) => { ((d.marks ??= {})[book.id] ??= {})[g.id] = r; });
  const auto = items.filter((q) => q.kind !== 'self'), selfs = items.length - auto.length;
  const typed = items.filter((q) => !locked(q) && draft[q.no]).length;

  const run = () => {
    const kept = Object.fromEntries(Object.entries(rec?.mine ?? {}).filter(([n]) => !(retry && rec!.wrong.includes(n))));
    save(gradeGroup(g, { ...kept, ...draft }, rec, new Date().toISOString()));
    setDraft({}); setRetry(false); onGraded();
    box.current?.scrollIntoView({ block: 'start' });
  };
  const self = (q: Answer, v: string) => { const r = gradeGroup(g, { ...rec!.mine, [q.no]: v }, rec, rec!.at); save({ ...r, tries: rec!.tries }); onGraded(); };

  const wrong = items.filter((q) => rec?.wrong.includes(q.no)), right = rec ? items.filter((q) => q.no in rec.mine && !rec.wrong.includes(q.no)).length : 0;
  const unknown = wrong.filter((q) => rec!.mine[q.no] === UNKNOWN).length;
  const left = rec ? items.filter((q) => !(q.no in rec.mine)).length : 0;
  const rows = only && !retry ? wrong : items, score = rec && isNote(book.id) ? noteScore(g, rec.mine, rec.wrong) : null;
  const dunno = (q: Answer, v: string) => <button type="button" className="dunno" aria-label={`${q.no}번 모름`} aria-pressed={v === UNKNOWN} onClick={() => set(q, v === UNKNOWN ? '' : UNKNOWN)}>모름</button>;
  const shown = g.items.find((q) => q.no === sol);

  return (
    <section className="section" aria-label="채점하기" ref={box} style={{ scrollMarginTop: 16 }}>
      <div className="card flush">
        <div className="mark-head">
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <p className="small muted">{book.name}{now ? ' · 지금 채점할 차례' : ''}</p>
            <h2 style={{ marginTop: 4 }}>{nameOf(g)}</h2>
            <p className="small muted num" style={{ marginTop: 4 }}>{place(g)}</p>
          </div>
          <button className="btn small quiet" onClick={openBook}><Icon name="book" />답지 바로가기</button>
        </div>
        {rec && !retry && (
          <div className="mark-foot" role="status">
            <p className="num" style={{ flex: '1 1 200px' }}>{score && <><span className="strong">{score.got}/{score.full}점</span> · </>}<span className="strong">맞음 {right}</span> · <span className={wrong.length ? 'bad' : ''}>틀림 {wrong.length}</span>{unknown ? ` (모름 ${unknown})` : ''}{left ? ` · 남음 ${left}` : ''}{score && score.same + score.varied > 0 && <span className="small muted" style={{ display: 'block' }}>원문항 {score.same}개 · 변형 {score.varied}개 틀림</span>}</p>
            {wrong.length > 0 && <Seg label="보기" value={only ? 'wrong' : 'all'} onChange={(v) => setOnly(v === 'wrong')} options={[{ value: 'all', label: '전체' }, { value: 'wrong', label: '틀린 문제' }]} />}
          </div>
        )}
        {canStart && <div className="mark-foot"><p className="small muted" style={{ flex: 1 }}>이미 채점한 곳</p><button className="link-btn small" onClick={startHere}>여기부터 채점</button></div>}
        <div className="list" style={{ borderTop: '1px solid var(--divider)' }} onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
          const xs = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input:not(:disabled)')], n = xs[xs.indexOf(e.target) + 1];
          if (n) n.focus(); else e.target.blur();
        }}>
          {rows.map((q) => {
            const lock = locked(q), v = val(q), bad = lock && rec!.wrong.includes(q.no);
            return (
              <div key={q.no} className={`q${lock ? '' : ' free'}`} data-no={q.no}>
                <span className="q-no">{q.no}{q.pt && <span className="tiny muted" style={{ display: 'block', fontWeight: 400 }}>{q.pt}점</span>}</span>
                {q.kind === 'self'
                  ? rec
                    ? <div className="picks ox" role="group" aria-label={`${q.no}번 직접 확인`}>{[['o', '맞음'], ['x', '틀림'], [UNKNOWN, '모름']].map(([o, t]) => <button key={o} type="button" aria-pressed={v === o} onClick={() => self(q, o)}>{t}</button>)}</div>
                    : <span className="small muted">서술 답 · 정답 보고 직접 확인</span>
                  : lock
                    ? <span>{bad ? <><span className="bad">틀림</span> <span className="muted">내 답</span> {show(q, v)} · <span className="muted">정답</span> <span className="strong">{show(q, q.ans)}{q.alt && ` 또는 ${show(q, q.alt)}`}</span></> : <><span className="strong">맞음</span> <span className="muted">{show(q, v)}</span></>}</span>
                    : q.kind === 'choice'
                      ? <div className="picks" role="group" aria-label={`${q.no}번 답`}>{[...'12345'].map((c) => <button key={c} type="button" aria-pressed={v.includes(c)} aria-label={`${q.no}번 ${c}`} onClick={() => set(q, q.ans.length > 1 ? (v.includes(c) ? v.replace(c, '') : [...v.replace(UNKNOWN, '') + c].sort().join('')) : v === c ? '' : c)}>{c}</button>)}{dunno(q, v)}</div>
                      : <div className="picks"><input className="input num" inputMode="numeric" autoComplete="off" enterKeyHint="next" aria-label={`${q.no}번 답`} placeholder={v === UNKNOWN ? '모름' : '숫자'} value={v === UNKNOWN ? '' : v} onChange={(e) => set(q, e.target.value.replace(/[^\d−–-]/g, ''))} />{dunno(q, v)}</div>}
                <span className="q-side">{(lock || (rec && q.kind === 'self')) && <button className={bad ? 'btn small' : 'link-btn small'} aria-label={`${q.no}번 해설`} onClick={() => setSol(q.no)}>해설</button>}</span>
                {q.kind === 'self' && rec && q.segs[0]?.x1 > 0 && <div className="q-full" style={{ maxWidth: 520 }}><PdfView book={book.id} label={`${q.no}번 정답`} at={{ ...q.segs[0], y1: Math.min(q.segs[0].y1, q.segs[0].y0 + (book.id === 'jnb' ? 64 : 36)) }} /></div>}
              </div>
            );
          })}
        </div>
        <div className="mark-foot">
          {(typed > 0 || !rec || retry) && <button className="btn" disabled={!typed && auto.length > 0 && !(selfs && !rec)} onClick={run}>{typed || !selfs ? `채점하기${typed ? ` · ${typed}문항` : ''}` : '정답 보기'}</button>}
          {rec && !retry && next && <button className={typed ? 'btn quiet' : 'btn'} onClick={onNext}>다음 · {next.title} {next.pages ? `${next.pages}쪽` : kindName(next)}</button>}
          {rec && !retry && wrong.some((q) => q.kind !== 'self') && <button className="btn quiet" onClick={() => { setRetry(true); setOnly(false); }}>틀린 문제 다시</button>}
          {retry && <button className="btn quiet" onClick={() => { setRetry(false); setDraft({}); }}>취소</button>}
          {g.kind === 'ex' && base.length < g.items.length && <button className="link-btn small" onClick={() => setAll((x) => !x)}>{all ? '예제 밑 문제만' : '예제도 같이'}</button>}
        </div>
      </div>
      {shown && <Solution book={book} g={g} q={shown} rec={rec} list={(wrong.some((x) => x.no === shown.no) ? wrong : items).map((x) => x.no)} onPick={setSol} onClose={() => setSol(null)} />}
    </section>
  );
}

/** 교재 해설지에서 그 문항 자리만 잘라 보여준다 */
function Solution({ book, g, q, rec, list, onPick, onClose }: { book: BookFile; g: AnswerGroup; q: Answer; rec?: MarkRec; list: string[]; onPick: (n: string) => void; onClose: () => void }) {
  const at = list.indexOf(q.no), mine = rec?.mine[q.no];
  const go = (n: number) => { onPick(list[n]); document.querySelector('.sheet')?.scrollTo({ top: 0 }); };
  return (
    <Sheet title={`${q.no}번 해설`} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <p className="small muted">{nameOf(g)}{q.tag && ` · ${q.tag}`}{q.pt && ` · ${q.pt}점`} · 답지 {q.segs[0]?.p}쪽</p>
        {q.kind !== 'self' && <p>{mine && <><span className="muted">내 답</span> {show(q, mine)} · </>}<span className="muted">정답</span> <span className="strong">{show(q, q.ans)}{q.alt && ` 또는 ${show(q, q.alt)}`}</span></p>}
        {q.segs.map((s) => <PdfView key={`${q.no}-${s.p}-${s.x0}-${s.y0}`} book={book.id} at={s} label={`${q.no}번 해설 · 답지 ${s.p}쪽`} />)}
        {list.length > 1 && (
          <div className="row">
            <button className="btn small quiet" disabled={at <= 0} onClick={() => go(at - 1)}><Icon name="chev-l" />{list[at - 1] ? `${list[at - 1]}번` : '이전'}</button>
            <span className="spacer" />
            <button className="btn small quiet" disabled={at >= list.length - 1} onClick={() => go(at + 1)}>{list[at + 1] ? `${list[at + 1]}번` : '다음'}<Icon name="chev-r" /></button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ───── 답지 넘겨 보기 ───── */
function Reader({ book, page, onPage, onBack }: { book: BookFile; page: number; onPage: (p: number) => void; onBack: () => void }) {
  const p = Math.min(Math.max(1, page), book.pages);
  const [zoom, setZoom] = useState(1), [n, setN] = useState(String(p));
  useEffect(() => setN(String(p)), [p]);
  const jump = () => { const v = Math.min(Math.max(1, Math.round(Number(n)) || p), book.pages); setN(String(v)); if (v !== p) onPage(v); };
  return (
    <div>
      <div className="pdf-bar">
        <button className="btn small quiet" onClick={onBack}><Icon name="chev-l" />채점</button>
        {book.groups.length > 0 && (
          <select className="input" aria-label="단원 바로가기" style={{ flex: '1 1 160px', minWidth: 0 }} value="" onChange={(e) => e.target.value && onPage(Number(e.target.value))}>
            <option value="">단원 바로가기</option>
            {book.groups.map((g) => <option key={g.id} value={g.items[0].segs[0]?.p}>{[g.part, g.title, g.sub, g.pages && `${g.pages}쪽`].filter(Boolean).join(' · ')}</option>)}
          </select>
        )}
        <div className="row" style={{ gap: 8 }}>
          <button className="icon-btn" aria-label="이전 쪽" disabled={p <= 1} onClick={() => onPage(p - 1)}><Icon name="chev-l" /></button>
          <input className="input num" style={{ width: 72, textAlign: 'center' }} inputMode="numeric" aria-label="답지 쪽 번호" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} onBlur={jump} onKeyDown={(e) => e.key === 'Enter' && jump()} />
          <span className="small muted num">/ {book.pages}</span>
          <button className="icon-btn" aria-label="다음 쪽" disabled={p >= book.pages} onClick={() => onPage(p + 1)}><Icon name="chev-r" /></button>
          <button className="btn small quiet" aria-pressed={zoom > 1} onClick={() => setZoom((z) => (z > 1 ? 1 : 2))}>{zoom > 1 ? '원래대로' : '확대'}</button>
        </div>
      </div>
      <PdfView key={p} book={book.id} at={{ p }} zoom={zoom} label={`${book.name} 답지 ${p}쪽`} />
    </div>
  );
}

/* ───── 번호를 못 읽은 답지: 직접 묶음 만들기 ───── */
function NoIndex({ book, refresh }: { book: BookFile; refresh: () => Promise<void> }) {
  const { toast } = useStore();
  const [t, setT] = useState(''), [n, setN] = useState(''), [p, setP] = useState('');
  const count = Number(n), page = Number(p), ok = t.trim() && count > 0 && count <= 200 && page > 0 && page <= book.pages;
  return (
    <section className="card stack" aria-label="직접 묶음 만들기">
      <h2>{book.name}</h2>
      <p className="small muted">번호 자동 인식 안 됨 (스캔본 등) · 묶음을 만들어 답지 보며 맞음/틀림 기록</p>
      <AskRule book={book} />
      <div className="row wrap">
        <input className="input" style={{ flex: '1 1 160px', minWidth: 0 }} aria-label="묶음 이름" placeholder="묶음 이름" value={t} onChange={(e) => setT(e.target.value)} />
        <input className="input narrow num" inputMode="numeric" aria-label="문항 수" placeholder="문항 수" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} />
        <input className="input narrow num" inputMode="numeric" aria-label="답지 쪽" placeholder="답지 쪽" value={p} onChange={(e) => setP(e.target.value.replace(/\D/g, ''))} />
        <button className="btn small" disabled={!ok} onClick={() => void saveBook({ ...book, groups: [...book.groups, manualGroup(`m-${book.groups.length + 1}`, t.trim(), count, page)] }).then(refresh).then(() => { setT(''); setN(''); setP(''); toast('묶음 만듦'); })}>만들기</button>
      </div>
    </section>
  );
}

/** 처음 보는 답지를 Claude가 받아 읽고 인식 규칙을 만들 수 있게 요청을 보낸다 */
function AskRule({ book }: { book: BookFile }) {
  const { state, toast } = useStore(), sync = useSync();
  const f = state.markFiles?.[book.id], cfg = getFbConfig(), [sent, setSent] = useState(false);
  if (!f || f.gone || !cfg || !sync.inboxId) return null;
  const send = async () => {
    try {
      const { sendRequest } = await import('../lib/fb');
      await sendRequest(cfg, sync.inboxId!, `답지 인식 규칙 요청 · ${f.name} · ${JSON.stringify({ id: book.id, root: f.root, chunks: f.chunks, size: f.size })}`, sync.device);
      setSent(true); toast('요청 보냄');
    } catch (e) { console.error(e); toast('보내기 실패 · 인터넷 확인'); }
  };
  return <button className="btn small quiet" style={{ alignSelf: 'flex-start' }} disabled={sent} onClick={() => void send()}>{sent ? '요청 보냄' : 'Claude에게 자동 채점 요청'}</button>;
}
