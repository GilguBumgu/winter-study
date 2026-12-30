#!/usr/bin/env node
// 대학 상세 조사 관리. 사용법:
//   node scripts/univinfo.mjs next [n]   오늘 조사할 대학 n곳(기본 8): 조사 전인 곳(모집인원 많은 순) → 확인일이 오래된 순
//   node scripts/univinfo.mjs missing    2028 산출방식 원문이 아직 없는 대학
//   node scripts/univinfo.mjs index      public/univinfo/index.json 다시 만들기(파일 고친 뒤 꼭 실행)
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const dir = new URL('../public/univinfo/', import.meta.url), root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const src = (f) => readFileSync(new URL(`src/data/${f}`, root), 'utf8');
const names = [...new Set(['jungsi', 'susi'].flatMap((f) => read(new URL(`public/ipsi/${f}.json`, root)).u.map((x) => x[0])))];
const files = () => readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => read(new URL(encodeURIComponent(f), dir)));
const short = (n) => (n === '한국외국어대학교' ? '한국외대' : n.replace('대학교', '대'));
const cmd = process.argv[2];
if (cmd === 'index') {
  const out = {};
  for (const d of files().sort((a, b) => a.u.localeCompare(b.u, 'ko'))) {
    const items = d.sections.flatMap((s) => s.items);
    out[d.u] = [d.checked, items.length, items.filter((i) => i.y === 2028).length];
  }
  writeFileSync(new URL('index.json', dir), JSON.stringify(out, null, 0).replaceAll('],', '],\n') + '\n');
  console.log(`${Object.keys(out).length} / ${names.length}곳`);
} else if (cmd === 'next') {
  const n = Number(process.argv[3] ?? 8), idx = existsSync(new URL('index.json', dir)) ? read(new URL('index.json', dir)) : {};
  const size = {};
  for (const m of src('recruit28.ts').split('export const BALANCE')[0].matchAll(/"([^"]+)": \[([^\]]+)\]/g)) size[m[1]] = Number(m[2].split(',').pop());
  const list = names.sort((a, b) => (idx[a]?.[0] ?? '').localeCompare(idx[b]?.[0] ?? '') || (size[b] ?? 0) - (size[a] ?? 0));
  for (const u of list.slice(0, n)) console.log(u, idx[u] ? `마지막 확인 ${idx[u][0]}` : '조사 전');
} else if (cmd === 'missing') {
  const plan = [...src('plan28.ts').matchAll(/\{ u: '([^']+)'([^\n]*)/g)], ok = new Set(plan.filter((m) => !m[2].includes('y27: true')).map((m) => m[1]));
  for (const m of src('univs.ts').matchAll(/name: '([^']+대학교[^']*)'/g)) ok.add(short(m[1]));
  const miss = names.filter((u) => !ok.has(u));
  console.log(miss.length, miss.join(', '));
} else { console.error('next [n] | missing | index'); process.exit(1); }
