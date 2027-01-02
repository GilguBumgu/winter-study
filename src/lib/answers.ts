// 해설지 PDF의 글자 위치에서 '문항 번호 · 정답 · 해설이 있는 자리'를 찾는다.
import { noteInfo, readNote } from './notebook';
// 교재 내용은 저장소에 넣지 않는다: 여기엔 읽는 규칙만 있고, 답은 내 기기에 넣은 PDF에서만 나온다.
export interface TextItem { s: string; x: number; y: number; h: number; w: number }
export interface TextPage { w: number; h: number; items: TextItem[] }

/** 해설이 있는 자리(쪽 번호는 1부터, 좌표는 PDF 포인트) */
export interface Seg { p: number; x0: number; x1: number; y0: number; y1: number }
export type AnswerKind = 'choice' | 'number' | 'self';
export interface Answer {
  /** 책 안에서 하나뿐인 이름 */
  id: string;
  /** 화면에 보이는 번호 */
  no: string;
  kind: AnswerKind;
  /** choice = '3' 또는 '34'(복수 정답), number = '-7', self = 원문(직접 비교) */
  ans: string; /** 복수정답 처리된 문항에서 함께 맞는 번호 */ alt?: string;
  segs: Seg[];
  /** 배점 · 원문항/변형(주간 오답) */
  pt?: number;
  tag?: '원문항' | '변형';
}
/** again 책에 다시 실린 문제(순서에서 뺌) · check 개념 확인 · ex 필수 예제(밑의 문제 = n-1) · end 단원 마무리 · set 그 밖의 한 묶음 */
export type GroupKind = 'check' | 'ex' | 'end' | 'set' | 'again';
export interface AnswerGroup { id: string; part: string; title: string; sub: string; kind: GroupKind; /** 교재 쪽 번호(답지에 적힌 경우) */ pages?: string; items: Answer[] }

const CIRCLED = '①②③④⑤';
const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
const isNum = (s: string) => /^[\d-]+$/.test(s);

/** 두 단으로 된 쪽에서 가운데 경계: 글자를 가장 덜 가르는 세로줄 */
export function columnSplit(pg: TextPage): number {
  const lo = pg.w * 0.42, hi = pg.w * 0.62;
  const body = pg.items.filter((t) => t.h < 17 && t.y > pg.h * 0.05 && t.y < pg.h * 0.95);
  let best = pg.w / 2, score = Infinity, run: number[] = [];
  for (let x = lo; x <= hi; x += 1) {
    const cut = body.filter((t) => t.x < x - 0.5 && t.x + t.w > x + 0.5).length;
    if (cut < score) { score = cut; run = [x]; } else if (cut === score) run.push(x);
  }
  // 오른쪽 단이 시작하기 바로 앞을 고른다(가장 긴 빈 구간의 끝)
  let cur: number[] = [], long: number[] = [];
  for (const x of run) { if (cur.length && x - cur[cur.length - 1] > 1.5) cur = []; cur.push(x); if (cur.length > long.length) long = [...cur]; }
  if (long.length) best = long[Math.floor(long.length / 2)];
  return best;
}

interface Mark { p: number; col: 0 | 1; y: number; h: number; type: 'q' | 'head'; no?: string; raw?: string; part?: string; title?: string; sub?: string; kind?: GroupKind; pages?: string }

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();

/** 정답 글자를 채점 방법으로 나눈다 */
export function classify(raw: string): { kind: AnswerKind; ans: string } {
  const t = raw.replace(/[\s,]/g, '').replace(/[−–－]/g, '-');
  if (t && [...t].every((c) => CIRCLED.includes(c))) return { kind: 'choice', ans: [...t].map((c) => CIRCLED.indexOf(c) + 1).sort().join('') };
  if (/^-?\d+$/.test(t)) return { kind: 'number', ans: String(Number(t)) };
  return { kind: 'self', ans: clean(raw) };
}

/** 내가 쓴 답이 맞는지. self는 직접 맞음/틀림을 고르므로 null */
export function grade(a: Pick<Answer, 'kind' | 'ans' | 'alt'>, mine: string): boolean | null {
  if (a.kind === 'self') return null;
  const t = mine.replace(/[\s,]/g, '').replace(/[−–－]/g, '-').replace(/[①②③④⑤]/g, (c) => String(CIRCLED.indexOf(c) + 1));
  if (!t) return null;
  if (a.kind === 'choice') return [...t].sort().join('') === a.ans || (!!a.alt && t === a.alt);
  return /^-?\d+$/.test(t) && String(Number(t)) === a.ans;
}

const KIND_NAME: Record<GroupKind, string> = { check: '개념 Check', ex: '필수 예제', end: '단원 마무리', set: '', again: '' };

/** 메가스터디 수능 수학 KICK 정답 및 해설 */
function kickMarks(pages: TextPage[]): Mark[] {
  const out: Mark[] = [];
  let book = '본책', unit = '';
  pages.forEach((pg, i) => {
    const mid = columnSplit(pg), col = (t: TextItem): 0 | 1 => (t.x >= mid ? 1 : 0), found: Mark[] = [];
    pg.items.forEach((t, k) => {
      const s = t.s.trim();
      if (s === '답' && t.h < 8) {
        const left = pg.items.filter((u) => col(u) === col(t) && near(u.y, t.y, 4) && u.x < t.x && t.x - u.x < 45 && isNum(u.s.trim())).sort((a, b) => a.x - b.x);
        const no = left.map((u) => u.s.trim()).join('');
        if (!no) return;
        let raw = '';
        for (let j = k + 1; j < pg.items.length; j++) { const u = pg.items[j]; if (!near(u.y, t.y, 9) || u.x <= t.x || col(u) !== col(t)) break; raw += u.s; }
        found.push({ p: i + 1, col: col(t), y: t.y, h: 12, type: 'q', no, raw });
      } else if (/^(본책|워크북) \d+/.test(s) && t.h < 8) {
        // 같은 줄(또는 바로 아래)에 단원 이름이나 Check · 필수 예제 · 단원 마무리
        const row = pg.items.filter((u) => col(u) === col(t) && near(u.y, t.y, 5) && u !== t).map((u) => u.s.trim()).join('');
        const kind: GroupKind = /Check/.test(row) ? 'check' : /예제/.test(row) ? 'ex' : /마무리/.test(row) ? 'end' : 'set';
        const nums = pg.items.filter((u) => near(u.y, t.y, 3) && u.x >= t.x && u.x < t.x + 50).sort((a, b) => a.x - b.x).map((u) => u.s).join('').match(/\d+/g)!.map(Number);
        const name = pg.items.filter((u) => col(u) === col(t) && near(u.h, 11.5, 0.3) && Math.abs(u.y - t.y) < 32 && /[가-힣]/.test(u.s)).map((u) => u.s.trim()).join(' ');
        found.push({ p: i + 1, col: col(t), y: t.y - (name ? 34 : 6), h: 0, type: 'head', part: s.slice(0, s.indexOf(' ')), title: name || undefined, sub: KIND_NAME[kind], kind, pages: nums[1] > nums[0] ? `${nums[0]}~${nums[1]}` : `${nums[0]}` });
      }
    });
    out.push(...found.sort((a, b) => a.col - b.col || a.y - b.y));
  });
  const total = new Map<string, number>(), seen = new Map<string, number>();
  const heads = out.filter((m) => m.type === 'head');
  for (const m of heads) if (m.title) total.set(`${m.part}|${m.title}`, (total.get(`${m.part}|${m.title}`) ?? 0) + 1);
  for (const m of heads) {
    book = m.part ?? book;
    if (m.title) {
      const k = `${book}|${m.title}`, n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      unit = (total.get(k) ?? 0) > 1 ? `${m.title} (${n})` : m.title; // 도함수의 활용 (1)(2)(3)
    }
    m.part = book; m.title = unit;
  }
  return out;
}

/** J&B 통합과학 개념완성 정답 및 해설(개념편 + 문제편) */
function jnbMarks(pages: TextPage[]): Mark[] {
  const out: Mark[] = [];
  let part = '개념편', chap = '', big = '', name = '';
  pages.forEach((pg, i) => {
    if (pg.items.some((t) => t.h > 17 && /빠른/.test(t.s))) return; // 끝의 빠른 정답 표
    const mid = columnSplit(pg), col = (t: TextItem): 0 | 1 => (t.x >= mid ? 1 : 0), found: Mark[] = [];
    pg.items.forEach((t, k) => {
      const s = t.s.trim();
      if (/^[ⅠⅡⅢⅣⅤⅥ]$|^[ⅠⅡⅢⅣⅤⅥ] /.test(s) && t.h >= 10 && t.h < 16) {
        const rest = pg.items.filter((u) => u !== t && col(u) === col(t) && near(u.y, t.y, 4) && u.x > t.x && u.x - t.x < 190).sort((a, b) => a.x - b.x).map((u) => u.s.trim()).join(' ');
        found.push({ p: i + 1, col: col(t), y: t.y - 14, h: 0, type: 'head', part: 'big', title: clean(`${s} ${rest}`) });
      } else if (/^\d$/.test(s) && t.h > 18 && t.h < 21) {
        found.push({ p: i + 1, col: col(t), y: t.y - 20, h: 0, type: 'head', part: 'chap', title: clean(pg.items.filter((u) => near(u.h, 17, 0.6) && near(u.y, t.y, 5) && u.x > t.x).map((u) => u.s).join(' ')) });
      } else if (/^0\d$/.test(s) && (near(t.h, 12.6, 0.4) || near(t.h, 25.3, 0.6))) {
        const r = pg.items.filter((u) => u !== t && col(u) === col(t) && u.h >= 11 && Math.abs(u.y - t.y) < 16 && u.x > t.x && /[가-힣]/.test(u.s)).sort((a, b) => a.x - b.x).map((u) => u.s.replace(/^\.\s*/, '').trim()).join(' ');
        found.push({ p: i + 1, col: col(t), y: t.y - t.h, h: 0, type: 'head', part: t.h > 20 ? '문제편' : '개념편', title: `${s} ${r}`.trim() });
      } else if (/^\d{1,3}$/.test(s) && (near(t.h, 14, 0.4) || near(t.h, 15, 0.4))) {
        const at = pg.items.findIndex((u, j) => j > k - 4 && col(u) === col(t) && near(u.y, t.y, 4) && u.x > t.x && u.x - t.x < 45 && (/^정답/.test(u.s.trim()) || (u.s.trim() === '정' && /^답/.test(pg.items[j + 1]?.s.trim() ?? ''))));
        if (at < 0) return;
        const a = pg.items[at], left = t.x, split = a.s.trim() === '정';
        let raw = split ? pg.items[at + 1].s.replace(/^\s*답\s*/, '') : a.s.replace(/^\s*정답\s*/, '');
        for (let j = at + (split ? 2 : 1); j < pg.items.length; j++) {
          const u = pg.items[j];
          if (col(u) !== col(t) || u.y < t.y - 6 || u.x < left + 20) break;
          if (/^(정답|오답|풀이)/.test(u.s.trim()) || (near(u.h, 7.5, 0.4) && /[가-힣]/.test(u.s))) break;
          raw += (u.y - a.y > 6 ? ' ' : '') + u.s;
          if (u.y - a.y > 160) break;
        }
        found.push({ p: i + 1, col: col(t), y: t.y, h: 15, type: 'q', no: String(Number(s)), raw });
      }
    });
    out.push(...found.sort((x, y) => x.col - y.col || x.y - y.y));
  });
  for (const m of out) if (m.type === 'head') {
    if (m.part === 'big') { big = m.title!; m.part = part; m.title = big; m.sub = '-'; continue; }
    if (m.part === 'chap') { chap = m.title!; m.part = part; m.title = chap; m.sub = '-'; continue; }
    part = m.part!; name = m.title!;
    m.title = part === '개념편' ? chap : big; m.sub = name;
  }
  return out;
}

/** 머리글·쪽 번호를 뺀 본문 범위(쪽 높이 비율) */
const EDGE = { kick: [0.05, 0.932], jnb: [0.0675, 0.945], plain: [0.05, 0.95] } satisfies Record<string, [number, number]>;

/** 표시(문항·제목) 사이를 잘라 해설 자리를 만든다. 단·쪽이 넘어가면 여러 조각 */
function segments(pages: TextPage[], a: Mark, b: Mark | undefined, [topR, botR]: [number, number]): Seg[] {
  const segs: Seg[] = [];
  const pageOf = (p: number) => pages[p - 1];
  const bounds = (p: number, c: number) => {
    const pg = pageOf(p), mid = columnSplit(pg);
    const xs = pg.items.filter((t) => (t.x >= mid ? 1 : 0) === c && t.y > pg.h * topR && t.y < pg.h * botR && t.h < 17);
    return { x0: Math.max(0, Math.min(...xs.map((t) => t.x)) - 8), x1: c === 0 ? mid - 4 : Math.min(pg.w, Math.max(...xs.map((t) => t.x + t.w)) + 10), top: pg.h * topR, bottom: pg.h * botR, ys: xs.map((t) => t.y), last: Math.max(0, ...xs.map((t) => t.y)) + 14 };
  };
  let p = a.p, c = a.col as number, y0 = a.y - a.h - 2;
  for (let g = 0; g < 8 && p <= pages.length; g++) {
    const bd = bounds(p, c), here = b && b.p === p && b.col === c;
    const y1 = here ? b.y - b.h - 2 : Math.min(bd.bottom, bd.last);
    if (y1 - y0 > 9 && bd.ys.some((y) => y > y0 && y < y1)) segs.push({ p, x0: bd.x0, x1: bd.x1, y0, y1 });
    if (here || !b) break;
    if (c === 0) c = 1; else { c = 0; p++; }
    y0 = bounds(p <= pages.length ? p : pages.length, c).top;
  }
  return segs;
}

/** 처음 보는 해설지: '번호 바로 옆에 ①~⑤'가 1씩 커지며 이어지는 곳만 믿는다 */
function plainMarks(pages: TextPage[]): Mark[] {
  type Hit = Mark & { n: number };
  const hits: Hit[] = [];
  pages.forEach((pg, i) => {
    const mid = columnSplit(pg), col = (t: TextItem): 0 | 1 => (t.x >= mid ? 1 : 0), found: Hit[] = [];
    pg.items.forEach((t) => {
      const one = t.s.trim().match(/^0*(\d{1,3})[.)]?\s*(?:정답|답)?\s*([①②③④⑤])$/);
      if (one) { found.push({ p: i + 1, col: col(t), y: t.y, h: t.h, type: 'q', n: Number(one[1]), no: String(Number(one[1])), raw: one[2] }); return; }
      const m = t.s.trim().match(/^0*(\d{1,3})[.)]?$/);
      if (!m) return;
      const next = pg.items.filter((u) => u !== t && near(u.y, t.y, 5) && u.x > t.x && u.x - t.x < 70).sort((a, b) => a.x - b.x).filter((u) => !/^(정답|답|정|:|\||\[|\])+$/.test(u.s.trim()))[0];
      const a = next?.s.trim().match(/^(?:정답|답)?\s*:?\s*([①②③④⑤])/);
      if (a) found.push({ p: i + 1, col: col(t), y: t.y, h: t.h, type: 'q', n: Number(m[1]), no: String(Number(m[1])), raw: a[1] });
    });
    // 한 줄에 여러 문항이 있는 답 표는 줄 순서대로
    hits.push(...found.sort((a, b) => a.col - b.col || (near(a.y, b.y, 3) ? 0 : a.y - b.y)));
  });
  const out: Mark[] = [], used: Hit[] = [];
  let run: Hit[] = [];
  const flush = () => {
    const step = run.filter((h, i) => i > 0 && h.n === run[i - 1].n + 1).length;
    if (run.length >= 5 && step >= (run.length - 1) * 0.75) {
      used.push(...run);
      const [a, b] = [run[0], run[run.length - 1]];
      out.push({ ...a, type: 'head', part: '자동 인식', title: `${a.no}–${b.no}번`, sub: `답지 ${a.p}쪽` }, ...run);
    }
    run = [];
  };
  for (const h of hits) {
    const last = run[run.length - 1];
    // 주관식이 섞이면 번호가 조금 건너뛸 수 있다
    if (last && !(h.n > last.n && h.n - last.n <= 4)) flush();
    run.push(h);
  }
  flush();
  // 문제집의 보기 번호를 정답으로 착각한 경우(번호가 띄엄띄엄이거나 한 번호에 몰림)는 통째로 버린다. 틀린 답으로 채점하는 것보다 낫다
  const most = Math.max(0, ...[...CIRCLED].map((c) => used.filter((h) => h.raw === c).length));
  if (used.length < 10 || used.length < hits.length * 0.6 || most > used.length * 0.5) return [];
  return out;
}

export type Layout = 'kick' | 'jnb';
export function layoutOf(pages: TextPage[]): Layout | null {
  let kick = 0, jnb = 0;
  for (const pg of pages) for (const t of pg.items) {
    if (t.s.trim() === '답' && t.h < 8) kick++;
    else if (/^정답/.test(t.s) && near(t.h, 9, 0.3)) jnb++;
  }
  return kick > 100 ? 'kick' : jnb > 100 ? 'jnb' : null;
}

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};

type Known = { key: string; name: string };
/** 규칙을 아는 교재면 이름과 고정 열쇠 */
function known(layout: Layout | null, groups: AnswerGroup[]): Known | null {
  const note = noteInfo(groups);
  if (note) return { key: `note-${note.subject}-${hash(groups[0].part)}-${note.round}`, name: note.name };
  if (layout === 'jnb') return { key: 'jnb', name: 'J&B 통합과학 개념완성' };
  if (layout !== 'kick') return null;
  const first = groups[0]?.title ?? '';
  if (/지수|로그|수열|삼각/.test(first)) return { key: 'kick-alg', name: '킥오프 대수' };
  if (/극한|미분|적분/.test(first)) return { key: 'kick-calc', name: '킥오프 미적분Ⅰ' };
  if (/순열|확률|통계/.test(first)) return { key: 'kick-stat', name: '킥오프 확률과 통계' };
  return null;
}

/** 다른 기기에서 같은 PDF를 넣어도 같은 이름이 나오게 해서 채점 기록을 잇는다 */
export function bookKey(groups: AnswerGroup[], layout: Layout | null, pages: number, size: number): string {
  return known(layout, groups)?.key ?? `f${hash(`${pages}|${size}`)}`;
}

export function bookName(layout: Layout | null, groups: AnswerGroup[], file: string): string {
  return known(layout, groups)?.name ?? (file.replace(/\.pdf$/i, '').replace(/[_\s]+/g, ' ').trim() || '교재');
}

/** 앱을 만들 때까지 이미 채점한 곳 다음(2026-12-30 기준). 앱에서 '여기부터 채점'으로 바꿀 수 있음 */
export const MARK_START: Record<string, string> = { 'kick-alg': '본책-47', jnb: '개념편-10' };

/** 그 묶음에서 채점할 문항: 필수 예제는 예제 밑 문제(n-1)만 */
export const targets = (g: AnswerGroup): Answer[] => {
  if (g.kind !== 'ex') return g.items;
  const sub = g.items.filter((q) => q.no.includes('-'));
  return sub.length ? sub : g.items;
};

/** 채점 순서. 킥오프: 단원마다 예제 밑 문제 → 단원 마무리(개념 Check 제외), 본책이 끝나면 워크북. 과학: 문제편만(본책 개념편은 채점 안 함) */
export function markQueue(key: string, groups: AnswerGroup[]): AnswerGroup[] {
  if (key !== 'jnb') return groups.filter((g) => g.kind !== 'check' && g.kind !== 'again');
  return groups.filter((g) => g.part === '문제편');
}

/** 다 채점했거나 '다음으로' 넘긴 묶음 */
export const isMarked = (g: AnswerGroup, r: MarkRec | undefined) => !!r && (!!r.done || targets(g).every((q) => q.no in r.mine));

/** 지금 채점할 차례와 그 뒤, 이미 끝난 것 */
export function markPlan(key: string, groups: AnswerGroup[], recs: Record<string, MarkRec> = {}, from = MARK_START[key]) {
  const q = markQueue(key, groups);
  // 본책을 빼기 전에 본책으로 정해 둔 시작 자리는 같은 차례의 문제편으로
  const book = key === 'jnb' ? groups.filter((g) => g.part === '개념편').findIndex((g) => g.id === from) : -1;
  const at = Math.max(0, book >= 0 ? Math.min(book, q.length - 1) : q.findIndex((g) => g.id === from));
  const todo = q.filter((g, i) => i >= at && !isMarked(g, recs[g.id]));
  const done = q.filter((g) => !todo.includes(g));
  return { now: todo[0] as AnswerGroup | undefined, next: todo.slice(1), done };
}

/** 번호를 못 읽은 답지: 이름·문항 수·답지 쪽만 정해 직접 O/X */
export function manualGroup(id: string, title: string, count: number, page: number): AnswerGroup {
  return { id, part: '직접 만든 묶음', kind: 'set', title, sub: `답지 ${page}쪽`, items: Array.from({ length: count }, (_, i) => ({ id: `${id}.${i + 1}`, no: String(i + 1), kind: 'self' as const, ans: '', segs: [{ p: page, x0: 0, x1: 0, y0: 0, y1: 0 }] })) };
}

/** 따로 받은 목차가 쓸 수 있는 모양인지 보고 다듬는다. 아니면 null */
export function readIndex(raw: unknown, pages: number): { name?: string; groups: AnswerGroup[] } | null {
  const r = raw as { name?: unknown; groups?: unknown } | null;
  if (!r || !Array.isArray(r.groups)) return null;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 80) : '');
  const seg = (s: Seg) => !!s && [s.p, s.x0, s.x1, s.y0, s.y1].every(n) && s.p >= 1 && s.p <= pages && s.x1 > s.x0 && s.y1 > s.y0;
  const ids = new Set<string>(), groups: AnswerGroup[] = [];
  for (const g of r.groups as AnswerGroup[]) {
    if (!g || !str(g.id) || ids.has(g.id) || !Array.isArray(g.items)) return null;
    ids.add(g.id);
    const nos = new Set(g.items.map((q) => q?.no));
    if (!g.items.length || nos.size !== g.items.length) return null;
    const kinds: AnswerKind[] = ['choice', 'number', 'self'];
    if (!g.items.every((q) => str(q.no) && kinds.includes(q.kind) && typeof q.ans === 'string' && (q.kind !== 'choice' || /^[1-5]+$/.test(q.ans)) && Array.isArray(q.segs) && q.segs.length > 0 && q.segs.every(seg))) return null;
    const kind: GroupKind = (['check', 'ex', 'end', 'set', 'again'] as const).find((k) => k === g.kind) ?? 'set';
    groups.push({ id: g.id, part: str(g.part), title: str(g.title), sub: str(g.sub), kind, ...(g.pages ? { pages: str(g.pages) } : {}), items: g.items.map((q) => ({ id: `${g.id}.${q.no}`, no: q.no, kind: q.kind, ans: q.ans, ...(q.kind === 'choice' && typeof q.alt === 'string' && /^[1-5]$/.test(q.alt) ? { alt: q.alt } : {}), segs: q.segs.map(({ p, x0, x1, y0, y1 }) => ({ p, x0, x1, y0, y1 })) })) });
  }
  return groups.length ? { ...(str(r.name) ? { name: str(r.name) } : {}), groups } : null;
}

/** 몰라서 못 푼 문항의 답 칸 값. 틀림으로 센다 */
export const UNKNOWN = '?';

/** 채점 기록: 번호 → 내 답(직접 확인 문항은 o/x, 모름은 UNKNOWN) */
export interface MarkRec { at: string; tries: number; mine: Record<string, string>; wrong: string[]; /** 한 번이라도 틀린 번호 */ ever?: string[]; /** 빈칸이 있어도 끝난 것으로 넘김 */ done?: boolean }

export function gradeGroup(g: AnswerGroup, mine: Record<string, string>, prev: MarkRec | undefined, at: string): MarkRec {
  const kept: Record<string, string> = {}, wrong: string[] = [];
  for (const q of g.items) {
    const v = mine[q.no]?.trim();
    if (!v) continue;
    const ok = v === UNKNOWN ? false : q.kind === 'self' ? (v === 'o' ? true : v === 'x' ? false : null) : grade(q, v);
    if (ok === null) continue;
    kept[q.no] = v;
    if (!ok) wrong.push(q.no);
  }
  const ever = g.items.map((q) => q.no).filter((n) => wrong.includes(n) || prev?.ever?.includes(n) || prev?.wrong.includes(n));
  return { at, tries: (prev?.tries ?? 0) + 1, mine: kept, wrong, ...(ever.length ? { ever } : {}), ...(prev?.done ? { done: true } : {}) };
}

export function readAnswers(pages: TextPage[]): AnswerGroup[] {
  const note = readNote(pages);
  if (note) return note;
  const layout = layoutOf(pages);
  const marks = layout === 'kick' ? kickMarks(pages) : layout === 'jnb' ? jnbMarks(pages) : plainMarks(pages);
  const groups: AnswerGroup[] = [];
  let g: AnswerGroup | null = null;
  marks.forEach((m, i) => {
    if (m.type === 'head') {
      if (m.sub === '-') return;
      // 이름은 기기·판이 달라도 같아야 채점 기록이 이어진다: 쪽 번호가 있으면 쪽, 없으면 그 편에서 몇 번째인지
      const part = m.part!, nth = groups.filter((x) => x.part === part).length + 1;
      g = { id: `${part}-${m.pages?.split('~')[0] ?? nth}`, part, title: m.title ?? '', sub: m.sub ?? '', kind: m.kind ?? 'set', ...(m.pages ? { pages: m.pages } : {}), items: [] };
      groups.push(g);
      return;
    }
    if (!g) { g = { id: '0', part: '', title: '처음', sub: '', kind: 'set', items: [] }; groups.push(g); }
    g.items.push({ id: `${g.id}.${m.no}`, no: m.no!, ...classify(m.raw ?? ''), segs: segments(pages, m, marks[i + 1], EDGE[layout ?? 'plain']) });
  });
  return groups.filter((x) => x.items.length);
}
