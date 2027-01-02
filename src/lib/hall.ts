// 관리형 독서실 시간표: 공부 덩어리를 교시 안에 넣는다(교시 중에는 드나들 수 없고, 쉬는 시간에는 걸치지 않게)
import type { Block } from './schedule';

export interface Slot { name: string; start: number; end: number }
/** 월~토. 밤 10시(6교시) 뒤에는 공부를 두지 않는다 */
export const PERIODS: Slot[] = [
  { name: '1교시', start: 480, end: 580 },
  { name: '2교시', start: 600, end: 720 },
  { name: '3교시', start: 800, end: 900 },
  { name: '4교시', start: 920, end: 1020 },
  { name: '5교시', start: 1100, end: 1200 },
  { name: '6교시', start: 1220, end: 1320 },
];
export const HALL_MEALS = [{ key: 'lunch', label: '점심', start: 720, end: 800 }, { key: 'dinner', label: '저녁', start: 1020, end: 1100 }];

/** 시간이 정해지기 전의 공부 덩어리. want분을 원하지만 min분까지 줄일 수 있다 */
export type HallItem = Omit<Block, 'start' | 'end' | 'minutes'> & { want: number; min: number };
const SHORT = 20; // 이보다 짧은 자투리에는 새 덩어리를 두지 않는다

/** 이미 찬 시간을 빼고 남은 교시 */
export function openSlots(slots: Slot[], taken: { start: number; end: number }[]): Slot[] {
  let out = slots;
  for (const t of taken) out = out.flatMap((s) => (t.end <= s.start || t.start >= s.end ? [s] : [{ ...s, end: t.start }, { ...s, start: t.end }].filter((x) => x.end > x.start)));
  return out.filter((s) => s.end - s.start >= SHORT);
}

/** 이어지는 조각 이름: math1 → math1~2 → math1~3 */
export const partKey = (key: string, n: number) => (n ? `${key.split('~')[0]}~${Number(key.split('~')[1] ?? 1) + n}` : key);

const cache = new Map<string, Block[] | null>();
/** 전부 들어가면 블록 목록, 안 들어가면 null. 단어가 맨 처음. 수학은 한 교시에 다 들어가면 그 교시에, 아니면 맨 앞에서 끝날 때까지 이어서, 나머지는 한 교시 안에 통째로 */
export function packHall(items: HallItem[], slots: Slot[]): Block[] | null {
  const id = JSON.stringify([items, slots]);
  const hit = cache.get(id);
  if (hit !== undefined) return hit && hit.map((b) => ({ ...b }));
  // 자리가 모자라면 단어 시간부터 조금씩 줄여 본다
  const v = items.find((x) => x.key === 'vocab'), p = items.find((x) => x.key === 'sciprob');
  const less = (it: HallItem | undefined) => (it ? [...new Set([it.want, Math.max(it.min, Math.min(it.want, 35)), it.min])] : [0]);
  let res: Block[] | null = null;
  for (const pm of p ? [...new Set([p.want, p.min])] : [0]) for (const m of less(v)) {
    res ??= pack(items.map((x) => (x === v ? { ...x, want: m } : x === p ? { ...x, want: pm } : x)), slots);
  }
  if (cache.size > 400) cache.clear();
  cache.set(id, res);
  return res && res.map((b) => ({ ...b }));
}

function pack(items: HallItem[], slots: Slot[]): Block[] | null {
  const free = slots.map((s) => ({ ...s, at: s.start }));
  const out: Block[] = [];
  const put = (it: HallItem, s: (typeof free)[number], minutes: number, key = it.key) => {
    const { want: _w, min: _m, ...b } = it; void _w; void _m;
    out.push({ ...b, key, minutes, start: s.at, end: s.at + minutes, period: s.name });
    s.at += minutes;
  };
  // 공부 시작은 항상 영어 단어
  const first = items.find((x) => x.key === 'vocab');
  if (first) { if (!free[0] || free[0].end - free[0].at < first.want) return null; put(first, free[0], first.want); }
  const math = items.filter((x) => x.track === 'math'), prob = items.find((x) => x.key === 'sciprob');
  // 통합과학 소단원: 개념 → 문제편을 사이에 다른 과목 없이 이어서
  const chain = prob ? [...items.filter((x) => x.key === 'sci'), prob] : [];
  const rest = items.filter((x) => x.track !== 'math' && x !== first && !chain.includes(x));
  for (const it of math) {
    let left = it.want, n = 0;
    const whole = free.find((s) => s.end - s.at >= it.want);
    for (const s of whole ? [whole] : free) {
      const cap = s.end - s.at;
      if (left <= 0 || cap < SHORT) continue;
      const m = Math.min(left, cap);
      put(n ? { ...it, sub: '이어서 · 본책 문제' } : it, s, m, partKey(it.key, n++));
      left -= m;
      if (left < SHORT) left = 0;
    }
    if (left > 0) return null;
  }
  if (!chain.length) { const r = packRest(rest, free, Infinity); return r && [...out, ...r.blocks].sort((a, b) => a.start - b.start); }
  let best: { cost: number; blocks: Block[] } | null = null;
  for (let k = 0; k < free.length; k++) {
    const c = putChain(chain, free, k);
    if (!c) continue;
    const r = packRest(rest, c.free, (best as { cost: number } | null)?.cost ?? Infinity, c.cost);
    if (r) best = { cost: r.cost, blocks: [...out, ...c.blocks, ...r.blocks] };
  }
  return best && best.blocks.sort((a, b) => a.start - b.start);
}

type Free = Slot & { at: number };
const strip = (it: HallItem) => { const { want: _w, min: _m, ...b } = it; void _w; void _m; return b; };

/** k번째 빈 교시부터 이어서 놓는다. 쉬는 시간은 괜찮고, 식사·수업이 끼면 비용을 더한다 */
function putChain(chain: HallItem[], free0: Free[], k: number): { blocks: Block[]; free: Free[]; cost: number } | null {
  const free = free0.map((s) => ({ ...s })), blocks: Block[] = [];
  let i = k, cost = k * 0.1;
  if (free[i].end - free[i].at < SHORT) return null;
  for (const it of chain) {
    let left = it.want, n = 0;
    while (left > 0) {
      const s = free[i];
      if (!s) return null;
      const cap = s.end - s.at;
      if (cap < SHORT) {
        const last = blocks.at(-1);
        if (cap > 0 && last && last.end === s.at) { last.end += cap; last.minutes += cap; s.at += cap; } // 자투리는 앞 칸에 붙인다
        if (!free[i + 1]) return null;
        const gap = free[i + 1].start - s.end;
        if (gap > 20) cost += 6 + gap / 30;
        i++;
        continue;
      }
      let m = Math.min(left, cap);
      if (left - m > 0 && left - m < 15) left = m; // 15분도 안 남으면 여기서 끝낸다
      if (m < SHORT) m = Math.min(SHORT, cap);
      blocks.push({ ...strip(it), ...(n ? { sub: '이어서' } : {}), key: partKey(it.key, n++), minutes: m, start: s.at, end: s.at + m, period: s.name });
      s.at += m; left -= m;
    }
  }
  return { blocks, free, cost };
}

/** 나머지 과목: 한 교시 안에 통째로 */
function packRest(rest: HallItem[], free0: Free[], limit: number, base = 0): { blocks: Block[]; cost: number } | null {
  const free = free0.map((s) => ({ ...s })), out: Block[] = [];
  const put = (it: HallItem, s: Free, minutes: number) => { out.push({ ...strip(it), minutes, start: s.at, end: s.at + minutes, period: s.name }); s.at += minutes; };
  const room = free.map((s) => s.end - s.at);
  const at: number[] = [];
  const min = room.map(() => 0), want = room.map(() => 0);
  let best: { cost: number; at: number[] } | null = null;
  const go = (i: number, cost: number) => {
    if (cost >= (best?.cost ?? limit)) return;
    if (i === rest.length) { best = { cost, at: [...at] }; return; }
    const it = rest[i];
    for (let s = 0; s < room.length; s++) {
      if (min[s] + it.min > room[s]) continue;
      const over = (w: number) => Math.max(0, w - room[s]);
      let c = over(want[s] + it.want) - over(want[s]) + s * 0.1;
      for (let j = 0; j < i; j++) if (at[j] > s) c += 1; // 원래 순서를 되도록 지킨다
      min[s] += it.min; want[s] += it.want; at.push(s);
      go(i + 1, cost + c);
      at.pop(); min[s] -= it.min; want[s] -= it.want;
    }
  };
  go(0, base);
  if (!best) return null;
  const pick = (best as { at: number[] }).at;
  free.forEach((s, k) => {
    const mine = rest.filter((_, i) => pick[i] === k);
    if (!mine.length) return;
    const cap = room[k], sum = mine.reduce((a, x) => a + x.want, 0);
    const len = mine.map((x) => x.want);
    if (sum > cap) {
      const give = mine.reduce((a, x) => a + x.want - x.min, 0);
      mine.forEach((x, i) => { len[i] = Math.max(x.min, Math.ceil((x.want - ((x.want - x.min) * (sum - cap)) / give) / 5) * 5); });
      for (let extra = len.reduce((a, b) => a + b, 0) - cap; extra > 0; extra--) len[len.findIndex((v, i) => v > mine[i].min)]--;
    } else if (cap - sum < 30) len[len.indexOf(Math.max(...len))] += cap - sum; // 자투리는 가장 긴 것에
    mine.forEach((x, i) => put(x, s, len[i]));
  });
  return { blocks: out, cost: (best as { cost: number }).cost };
}

/** 꼭 해야 하는 것만 남았는데도 통째로 안 들어갈 때: 같은 비율로 줄여 순서대로 나눠 넣는다 */
export function pourHall(items: HallItem[], slots: Slot[]): Block[] {
  const cap = slots.reduce((a, s) => a + s.end - s.start, 0), sum = items.reduce((a, x) => a + x.want, 0);
  const rate = Math.min(1, cap / Math.max(1, sum)), out: Block[] = [];
  const free = slots.map((s) => ({ ...s, at: s.start }));
  for (const it of items) {
    const { want, min: _m, ...b } = it; void _m;
    let left = Math.floor(want * rate), n = 0;
    for (const s of free) {
      const m = Math.min(left, s.end - s.at);
      if (m <= 0) continue;
      out.push({ ...b, split: true, key: partKey(it.key, n), ...(n ? { sub: '이어서' } : {}), minutes: m, start: s.at, end: s.at + m, period: s.name });
      n++; s.at += m; left -= m;
    }
  }
  return out;
}

/** 입실 07:00, 퇴실 23:00 */
const OPEN = 420, CLOSE = 1380;
export interface HallNow { focus: boolean; name: string; period?: string; next: string; left: number }
/** 지금 독서실이 집중시간인지 쉬는·식사시간인지, 다음 시간까지 몇 초인지. sec = 그날 0시부터 지난 초 */
export function hallNow(sec: number): HallNow | null {
  if (sec < OPEN * 60 || sec >= CLOSE * 60) return null;
  const restAt = (m: number) => HALL_MEALS.find((x) => x.start === m)?.label.concat('시간') ?? (m === PERIODS[PERIODS.length - 1].end ? '자율학습' : '쉬는시간');
  const i = PERIODS.findIndex((p) => sec < p.end * 60);
  if (i < 0) return { focus: false, name: '자율학습', next: '퇴실', left: CLOSE * 60 - sec };
  const p = PERIODS[i];
  if (sec >= p.start * 60) return { focus: true, name: '집중시간', period: p.name, next: restAt(p.end), left: p.end * 60 - sec };
  return { focus: false, name: i ? restAt(PERIODS[i - 1].end) : '입실시간', next: '집중시간', left: p.start * 60 - sec };
}
/** 남은 시간 00:00, 1시간이 넘으면 0:00:00 */
export function fmtLeft(sec: number): string {
  const h = Math.floor(sec / 3600), two = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:` : ''}${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}`;
}
