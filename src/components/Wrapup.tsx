import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { draftReview, SELF_LABEL, verdict } from '../lib/review';
import { stopTimer } from '../lib/actions';
import { fmtMD, fmtMDW, type ISODate } from '../lib/date';
import { SUBJECT_NAME, SUBJECTS, type DayReview } from '../types';
import { Icon, Seg, Sheet, shortName, unitName } from './ui';

const hm = (m: number) => `${Math.floor(m / 60)}시간 ${m % 60}분`;
const dateText = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtMD(s) : s);

/** 오늘 화면 맨 아래: 오늘 공부 마무리 */
export function WrapupSection() {
  const { state, today } = useStore();
  const [open, setOpen] = useState(false);
  const r = state.reviews?.[today];
  return (
    <section className="section" aria-label="오늘 공부 마무리">
      <div className="card row wrap" style={{ gap: 16 }}>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <h2 style={{ fontSize: 20 }}>오늘 공부 마무리</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {r
              ? `${verdict(r.score).word} · ${r.score}점 · ${hm(r.minutes)} · 계획 ${r.done}/${r.planned}강${r.self ? ` · 스스로 ${SELF_LABEL[r.self]}` : ''}`
              : '오늘 한 것 정리, 못 한 강 다시 배치, 하루 평가까지 한 번에.'}
          </p>
        </div>
        <button className={r ? 'btn quiet' : 'btn'} onClick={() => setOpen(true)}>
          <Icon name="check" />{r ? '다시 열기' : '마무리하기'}
        </button>
      </div>
      {open && <WrapupSheet onClose={() => setOpen(false)} />}
    </section>
  );
}

function WrapupSheet({ onClose }: { onClose: () => void }) {
  const { state, update, today, toast } = useStore();
  const byId = useMemo(() => new Map(state.courses.map((c) => [c.id, c])), [state.courses]);
  // 열 때 한 번 계산(타이머가 돌아도 화면이 흔들리지 않게)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { review } = useMemo(() => draftReview(state, today), []);
  const [self, setSelf] = useState<string>(review.self ? String(review.self) : '');
  const [good, setGood] = useState(review.good ?? '');
  const [bad, setBad] = useState(review.bad ?? '');
  const [tmr, setTmr] = useState(review.tomorrow ?? '');
  const v = verdict(review.score);
  const subjects = SUBJECTS.filter((s) => review.bySubject[s.id]);

  const save = () => {
    update((d) => {
      if (d.timer) stopTimer(d);
      const fresh = draftReview(d, today);
      d.plan = fresh.plan;
      d.reviews ??= {};
      d.reviews[today] = {
        ...fresh.review,
        self: self ? Number(self) : undefined,
        good: good.trim() || undefined,
        bad: bad.trim() || undefined,
        tomorrow: tmr.trim() || undefined,
      };
    });
    toast(review.moved.length ? `마무리했어요. 못 들은 ${review.moved.length}강은 내일부터 다시 배치했어요.` : '마무리했어요. 수고했어요.');
    onClose();
  };

  return (
    <Sheet title={`${fmtMDW(today)} 마무리`} onClose={onClose}>
      <div className="stack wrap-sheet" style={{ gap: 22 }}>
        <div>
          <h3 className="wrap-h">오늘 한 것</h3>
          <div className="kv-row" style={{ gap: 12 }}>
            <div>
              <p className="display num" style={{ fontSize: 28 }}>{hm(review.minutes)}</p>
              <p className="small muted">목표 {review.target / 60}시간{review.target ? ` · ${Math.round((review.minutes / review.target) * 100)}%` : ''}</p>
            </div>
            <div>
              <p className="display num" style={{ fontSize: 28 }}>{review.done}<span className="muted" style={{ fontSize: 18 }}>/{review.planned}강</span></p>
              <p className="small muted">계획 강{review.ahead ? ` · 앞당겨 ${review.ahead}강 더` : ''} · 시간표 {review.blocksDone}/{review.blocksTotal}칸</p>
            </div>
          </div>
          {subjects.length > 0 && (
            <div className="list wrap-list" style={{ marginTop: 10 }}>
              {subjects.map((s) => (
                <div key={s.id} className="row small"><span>{SUBJECT_NAME[s.id]}</span><span className="spacer" /><span className="num">{hm(review.bySubject[s.id]!)}</span></div>
              ))}
            </div>
          )}
          {state.timer && <p className="tiny muted" style={{ marginTop: 8 }}>돌아가는 타이머는 저장할 때 멈춰요.</p>}
        </div>

        <div>
          <h3 className="wrap-h">바뀐 계획</h3>
          {review.moved.length === 0 && review.finish.length === 0 ? (
            <p className="small muted">계획대로 했어요. 바뀌는 것 없어요.</p>
          ) : (
            <div className="list wrap-list">
              {review.moved.map((m) => (
                <div key={`${m.courseId}-${m.n}`} className="row small">
                  <span>{shortName(byId.get(m.courseId))} {unitName(byId.get(m.courseId), m.n)}</span>
                  <span className="spacer" />
                  <span className="muted num">{m.to ? `→ ${fmtMDW(m.to)}` : '→ 3/24 이후'}</span>
                </div>
              ))}
              {review.finish.map((f) => (
                <div key={f.courseId} className="row small">
                  <span>{shortName(byId.get(f.courseId))} 예상 완강</span>
                  <span className="spacer" />
                  <span className="num">{dateText(f.before)} → <strong>{dateText(f.after)}</strong></span>
                </div>
              ))}
            </div>
          )}
          {review.moved.length > 0 && <p className="tiny muted" style={{ marginTop: 6 }}>저장하면 못 들은 강을 내일부터 다시 배치해요. 오늘 기록은 그대로 남아요.</p>}
        </div>

        <div>
          <h3 className="wrap-h">평가</h3>
          <p><strong>{v.word}</strong> <span className="muted num">· {review.score}점</span></p>
          <p className="small muted" style={{ marginTop: 2 }}>{v.line}</p>
          <p className="tiny muted" style={{ marginTop: 2 }}>계획 강 60% + 목표 시간 40%로 계산</p>
          <p className="small" style={{ marginTop: 14, marginBottom: 6 }}>스스로 평가</p>
          <div className="self-seg"><Seg label="스스로 평가" value={self} onChange={setSelf}
            options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: SELF_LABEL[n] }))} /></div>
          <label className="wrap-field">
            <span className="small">잘한 점</span>
            <textarea className="input textarea" rows={2} value={good} onChange={(e) => setGood(e.target.value)} placeholder="예: 킥오프 세트 2시간 안에 끝냄" />
          </label>
          <label className="wrap-field">
            <span className="small">아쉬운 점</span>
            <textarea className="input textarea" rows={2} value={bad} onChange={(e) => setBad(e.target.value)} placeholder="예: 점심 뒤 40분 늦게 시작" />
          </label>
          <label className="wrap-field">
            <span className="small">내일 다짐</span>
            <textarea className="input textarea" rows={2} value={tmr} onChange={(e) => setTmr(e.target.value)} placeholder="예: 8시 정각에 수학 시작" />
          </label>
        </div>

        <button className="btn" style={{ alignSelf: 'stretch', justifyContent: 'center' }} onClick={save}>마무리 저장</button>
      </div>
    </Sheet>
  );
}

/** 성취도 화면: 지난 마무리 기록 */
export function ReviewHistory() {
  const { state } = useStore();
  const [open, setOpen] = useState<ISODate | null>(null);
  const byId = new Map(state.courses.map((c) => [c.id, c]));
  const list = Object.entries(state.reviews ?? {}).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 21) as [ISODate, DayReview][];
  if (!list.length) return null;
  return (
    <section className="section" aria-label="하루 마무리 기록">
      <div className="section-head"><h2>하루 마무리 기록</h2><span className="small muted">최근 {list.length}일</span></div>
      <div className="card flush list">
        {list.map(([d, r]) => (
          <div key={d}>
            <button className="review-row" aria-expanded={open === d} onClick={() => setOpen(open === d ? null : d)}>
              <span className="strong num" style={{ width: 84, flex: 'none' }}>{fmtMDW(d)}</span>
              <span className="small" style={{ flex: 1, minWidth: 0 }}>
                {verdict(r.score).word} <span className="muted num">· {r.score}점 · {hm(r.minutes)} · {r.done}/{r.planned}강{r.self ? ` · 스스로 ${SELF_LABEL[r.self]}` : ''}</span>
              </span>
              <Icon name={open === d ? 'chev-u' : 'chev-d'} />
            </button>
            {open === d && (
              <div className="review-body small">
                {r.good && <p><span className="muted">잘한 점</span> {r.good}</p>}
                {r.bad && <p><span className="muted">아쉬운 점</span> {r.bad}</p>}
                {r.tomorrow && <p><span className="muted">다짐</span> {r.tomorrow}</p>}
                {r.moved.length > 0 && <p><span className="muted">옮긴 강</span> {r.moved.length}개</p>}
                {r.finish.length > 0 && <p><span className="muted">완강 예상</span> {r.finish.map((f) => `${shortName(byId.get(f.courseId))} ${dateText(f.before)}→${dateText(f.after)}`).join(', ')}</p>}
                {!r.good && !r.bad && !r.tomorrow && !r.moved.length && <p className="muted">메모 없음</p>}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
