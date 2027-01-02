// 주간 오답 시험지의 '정답과 해설' PDF를 읽는다. 문제와 답은 저장소에 없고, 내 기기에 넣은 PDF에서만 나온다.
import { classify, type Answer, type AnswerGroup, type Seg, type TextItem, type TextPage } from './answers';
import type { SubjectId } from '../types';

const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
const row = (pg: TextPage, y: number, d = 2) => pg.items.filter((t) => near(t.y, y, d)).sort((a, b) => a.x - b.x);
const text = (ts: TextItem[]) => ts.map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim();

/** 한 줄의 칸들: 붙어 있는 글자는 한 칸으로 */
function cells(pg: TextPage, label: TextItem): { c: number; s: string }[] {
  const out: { x0: number; x1: number; s: string }[] = [];
  for (const t of row(pg, label.y)) {
    if (t.x < label.x + label.w) continue;
    const last = out[out.length - 1];
    if (last && t.x - last.x1 < 4) { last.s += t.s.trim(); last.x1 = t.x + t.w; } else out.push({ x0: t.x, x1: t.x + t.w, s: t.s.trim() });
  }
  return out.map((o) => ({ c: (o.x0 + o.x1) / 2, s: o.s }));
}

/** 오답 시험지 해설이 아니거나 정답표와 해설의 답이 하나라도 다르면 null */
export function readNote(pages: TextPage[]): AnswerGroup[] | null {
  const first = pages[0];
  const head = first?.items.map((t) => row(first, t.y)).find((r) => /주간\s*오답\s*\d+\s*회/.test(text(r)));
  if (!head) return null;
  const round = text(head).match(/주간\s*오답\s*(\d+)\s*회/)![1];
  const under = first.items.filter((t) => t.y > head[0].y + 8 && t.y < head[0].y + 45).sort((a, b) => a.y - b.y)[0];
  const part = (under ? text(row(first, under.y)) : '').split('·')[0].trim() || '오답';

  const items: Answer[] = [];
  const labels = (pg: TextPage, s: string) => pg.items.filter((t) => t.s.trim() === s).sort((a, b) => a.y - b.y);
  for (const pg of pages) for (const no of labels(pg, '번호')) {
    const line = (s: string) => { const l = labels(pg, s).find((t) => t.y > no.y && t.y < no.y + 100); return l ? cells(pg, l) : []; };
    const ans = line('정답'), pts = line('배점'), kinds = line('구분');
    for (const n of cells(pg, no)) {
      const at = (xs: { c: number; s: string }[]) => xs.find((x) => near(x.c, n.c, 14))?.s;
      const a = at(ans), pt = Number(at(pts)), k = at(kinds);
      if (!/^\d+$/.test(n.s) || !a) return null;
      items.push({ id: `note.${n.s}`, no: n.s, ...classify(a), segs: [], ...(pt > 0 ? { pt } : {}), ...(k ? { tag: k.startsWith('변') ? '변형' as const : '원문항' as const } : {}) });
    }
  }
  if (!items.length || new Set(items.map((q) => q.no)).size !== items.length) return null;

  // 해설: 왼쪽 끝의 '12.'로 시작하는 줄
  const left = Math.min(...pages.flatMap((pg) => pg.items.map((t) => t.x)));
  const heads = pages.flatMap((pg, i) => pg.items.filter((t) => t.x < left + 6 && /^\d{1,2}\./.test(t.s.trim())).sort((a, b) => a.y - b.y).flatMap((t) => {
    const m = text(row(pg, t.y).filter((u) => u.x < left + 90)).match(/^(\d{1,2})\.\s*(?:정답\s*)?([①②③④⑤]|-?\d[\d ]*)$/);
    return m ? [{ p: i + 1, y: t.y, no: m[1], ans: classify(m[2]).ans }] : [];
  }));
  for (const q of items) {
    const i = heads.findIndex((h) => h.no === q.no), a = heads[i], b = heads[i + 1];
    if (!a || a.ans !== q.ans) return null;
    for (let p = a.p; p <= (b?.p ?? pages.length); p++) {
      const pg = pages[p - 1], y0 = p === a.p ? a.y - 16 : Math.max(0, Math.min(...pg.items.map((t) => t.y)) - 16);
      const body = pg.items.filter((t) => t.y > y0 && (b?.p !== p || t.y < b.y - 12));
      if (!body.length) continue;
      const seg: Seg = { p, x0: Math.max(0, left - 10), x1: Math.min(pg.w, Math.max(...pg.items.map((t) => t.x + t.w)) + 12), y0, y1: Math.min(b?.p === p ? b.y - 15 : pg.h, Math.max(...body.map((t) => t.y)) + 14) };
      q.segs.push(seg);
    }
  }
  return [{ id: 'note', part, title: `주간 오답 ${round}회`, sub: '', kind: 'set', items }];
}

/** 오답 시험지면 과목·회차·이름 */
export function noteInfo(groups: AnswerGroup[]): { subject: SubjectId; round: number; area: string; name: string } | null {
  const g = groups[0];
  if (g?.id !== 'note') return null;
  const round = Number(g.title.match(/(\d+)회/)?.[1] ?? 0), area = g.part.match(/\(([^)]+)\)/)?.[1] ?? g.part;
  const subject: SubjectId = /수학/.test(g.part) ? 'math' : /국어/.test(g.part) ? 'kor' : 'sci';
  return { subject, round, area, name: `${area} ${g.title}` };
}
export const isNote = (id: string) => id.startsWith('note-');

/** 점수: 맞은 배점 / 전체 배점, 그리고 원문항·변형에서 틀린 수 */
export function noteScore(g: AnswerGroup, mine: Record<string, string>, wrong: string[]) {
  const sum = (xs: Answer[]) => Math.round(xs.reduce((s, q) => s + (q.pt ?? 0), 0) * 10) / 10;
  const miss = (t: string) => g.items.filter((q) => q.tag === t && wrong.includes(q.no)).length;
  return { got: sum(g.items.filter((q) => q.no in mine && !wrong.includes(q.no))), full: sum(g.items), same: miss('원문항'), varied: miss('변형') };
}
