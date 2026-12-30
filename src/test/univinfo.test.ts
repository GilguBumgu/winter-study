import { describe, expect, it } from 'vitest';
import { RECRUIT28, BALANCE, LOCAL, ESSAY28, DOCTOR28 } from '../data/recruit28';
import { SECTIONS, type InfoIndex, type UnivInfo } from '../lib/univinfo';
import jungsi from '../../public/ipsi/jungsi.json?raw';
import susi from '../../public/ipsi/susi.json?raw';

const files = import.meta.glob('../../public/univinfo/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const names = new Set([jungsi, susi].flatMap((t) => (JSON.parse(t).u as [string][]).map((x) => x[0])));
const sum = (o: Record<string, number[]>, f: (v: number[]) => number) => Object.values(o).reduce((n, v) => n + f(v), 0);

describe('대교협 2028 모집인원', () => {
  it('원문 합계와 일치', () => {
    expect(sum(RECRUIT28, (v) => v[15])).toBe(348789);
    for (const [u, v] of Object.entries(RECRUIT28)) expect(v.slice(0, 15).reduce((a, b) => a + b, 0), u).toBe(v[15]);
    expect(sum(BALANCE, (v) => v[0])).toBe(15263); expect(sum(LOCAL, (v) => v[0] + v[1])).toBe(27446);
    expect(sum(ESSAY28, (v) => v[0])).toBe(12727); expect(sum(DOCTOR28, (v) => v[2])).toBe(610);
  });
});

describe('대학 상세 조사 파일', () => {
  const idx = files['../../public/univinfo/index.json'] as InfoIndex;
  const all = Object.entries(files).filter(([p]) => !p.endsWith('/index.json')) as [string, UnivInfo][];
  it('목록(index.json)이 파일과 같다 → 다르면 node scripts/univinfo.mjs index', () => {
    expect(Object.keys(idx).sort()).toEqual(all.map(([, d]) => d.u).sort());
    for (const [, d] of all) { const it = d.sections.flatMap((s) => s.items); expect(idx[d.u], d.u).toEqual([d.checked, it.length, it.filter((i) => i.y === 2028).length]); }
  });
  it.each(all)('%s 형식', (path, d) => {
    expect(path.normalize('NFC').endsWith(`/${d.u}.json`)).toBe(true); expect(names.has(d.u), d.u).toBe(true);
    expect(d.checked).toMatch(/^20\d\d-\d\d-\d\d$/); expect(d.src.length).toBeGreaterThan(0);
    for (const s of d.src) { expect(s.url).toMatch(/^https?:\/\//); expect(s.label.trim()).not.toBe(''); }
    expect(new Set(d.sections.map((s) => s.t)).size).toBe(d.sections.length);
    for (const s of d.sections) {
      expect((SECTIONS as readonly string[]).includes(s.t), s.t).toBe(true); expect(s.items.length).toBeGreaterThan(0);
      for (const i of s.items) {
        const at = `${d.u} ${s.t} ${i.k}`;
        expect(d.src[i.s], at).toBeTruthy(); expect(i.v.length, at).toBeGreaterThan(0); expect(i.v.length, `${at} 너무 김`).toBeLessThanOrEqual(220);
        // 단답형만. '~다/~요' 문장 금지
        expect(/(니다|[가-힣]다|해요|예요|이에요|세요)[.!]?\s*$/.test(i.v), `${at} 문장체`).toBe(false);
        if (i.y != null) expect([2026, 2027, 2028].includes(i.y), at).toBe(true);
      }
    }
    for (const t of d.tables ?? []) { expect(d.src[t.s], t.t).toBeTruthy(); for (const r of t.rows) expect(r.length, `${d.u} ${t.t} ${r[0]}`).toBe(t.cols.length); }
  });
});
