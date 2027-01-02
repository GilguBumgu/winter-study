// 답지 PDF를 연결된 기기끼리 이어 쓴다.
// 파일을 조각내 내 Firestore의 spaces에 넣고(문서 이름 = 무작위 열쇠의 해시라 열쇠를 모르면 못 찾음), 열쇠는 동기화되는 앱 상태에만 둔다.
import { useSyncExternalStore } from 'react';
import { deviceId } from './device';
import { getFbConfig } from './fbconfig';
import { currentState, syncOn } from './sync';
import { getFile, importBook, listBooks, removeBook, saveBook, type BookFile } from './pdfbook';
import { readIndex } from './answers';
import { isNote } from './notebook';
import type { AppState, MarkFile, SubjectId } from '../types';

/** 조각 크기(바이트). base64로 약 96만 글자라 문서 한도(100만) 안 */
export const PART = 720_000;
/** 무료 저장 공간(1GB)을 한 파일이 다 쓰지 않게 */
export const MAX_SHARE = 150 * 1048576;
const AT_ONCE = 3;

export async function partId(root: string, i: number): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`winter-study:file:${root}:${i}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
const newRoot = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

const toB64 = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => { const s = r.result as string; res(s.slice(s.indexOf(',') + 1)); };
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});
function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const t = atob(s), out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
}

async function pool(n: number, f: (i: number) => Promise<void>, onDone: (k: number) => void) {
  let i = 0, k = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, n) }, async () => { while (i < n) { await f(i++); onDone(++k); } }));
}

/** 이 기기가 할 일: 받기 · 올리기 · 이미 올라간 것과 잇기 · 목차 받기 · 다른 기기에서 뺀 것 빼기 */
export function syncJobs(local: BookFile[], shared: Record<string, MarkFile>, subject: SubjectId) {
  const mine = new Set(local.map((b) => b.id));
  return {
    down: Object.entries(shared).filter(([id, f]) => !f.gone && !mine.has(id)).sort((a, b) => Number(b[1].subject === subject) - Number(a[1].subject === subject)),
    link: local.filter((b) => shared[b.id] && !shared[b.id].gone && b.root !== shared[b.id].root),
    index: local.filter((b) => shared[b.id]?.index && !shared[b.id].gone && b.index !== shared[b.id].index),
    drop: local.filter((b) => shared[b.id]?.gone && b.root === shared[b.id].root),
    up: local.filter((b) => (!shared[b.id] || (shared[b.id].gone && b.root !== shared[b.id].root)) && b.size <= MAX_SHARE),
  };
}

export interface BookSync { busy: { id: string; name: string; text: string } | null; errors: Record<string, string>; /** 로컬 목록이 바뀔 때마다 +1 */ rev: number }
let snap: BookSync = { busy: null, errors: {}, rev: 0 };
const ls = new Set<() => void>();
const set = (p: Partial<BookSync>) => { snap = { ...snap, ...p }; ls.forEach((l) => l()); };
export const useBookSync = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => snap);

let running = false, again = false;
export interface SyncCtx { update: (f: (d: AppState) => void) => void; subject: () => SubjectId }
const files = () => currentState()?.markFiles ?? {};
/** 끊긴 채 끝없이 기다리지 않게 */
const limit = <T,>(p: Promise<T>) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('서버 응답 없음')), 60_000))]);

const why = (e: unknown) => {
  const c = (e as { code?: string }).code;
  return !navigator.onLine || c === 'unavailable' ? '인터넷 연결 필요' : c === 'resource-exhausted' ? '오늘 무료 사용량 초과 · 내일 이어서' : (e as Error).name === 'QuotaExceededError' ? '기기 저장 공간 부족' : (e as Error).message || '실패';
};

export async function runBookSync(ctx: SyncCtx): Promise<void> {
  if (running) { again = true; return; }
  const cfg = getFbConfig();
  if (!cfg || !syncOn()) return;
  running = true;
  const failed = new Set<string>(), reread = new Set<string>();
  set({ errors: {} });
  try {
    const fb = await import('./fb');
    for (let guard = 0; guard < 60 && syncOn(); guard++) {
      again = false;
      // 오답 해설을 못 읽던 예전 버전이 받아 둔 것은 다시 받아 읽는다
      const stale = (await listBooks()).find((b) => isNote(b.id) && b.groups[0]?.id !== 'note' && files()[b.id] && !reread.has(b.id));
      if (stale) { reread.add(stale.id); await removeBook(stale.id); }
      const j = syncJobs(await listBooks(), files(), ctx.subject());
      const link = j.link[0], idx = j.index.find((b) => !failed.has(b.id)), drop = j.drop[0], down = j.down.find(([id]) => !failed.has(id)), up = j.up.find((b) => !failed.has(b.id));
      if (link) { await saveBook({ ...link, root: files()[link.id].root, up: undefined }); set({ rev: snap.rev + 1 }); continue; }
      if (drop) { await removeBook(drop.id); set({ rev: snap.rev + 1 }); continue; }
      if (idx) {
        const key = files()[idx.id].index!;
        set({ busy: { id: idx.id, name: idx.name, text: '정답·해설 목차 받는 중' } });
        try {
          const s = await limit(fb.getPart(cfg, await partId(key, 0)));
          const r = s ? readIndex(JSON.parse(new TextDecoder().decode(fromB64(s))), idx.pages) : null;
          if (!r) throw new Error('목차 읽기 실패');
          await saveBook({ ...idx, groups: r.groups, name: r.name ?? idx.name, index: key, guess: undefined });
          set({ rev: snap.rev + 1 });
        } catch (e) { console.error('목차 실패', e); failed.add(idx.id); set({ errors: { ...snap.errors, [idx.id]: why(e) } }); }
        set({ busy: null });
        continue;
      }
      const id = down?.[0] ?? up?.id;
      if (!id) break;
      const name = down?.[1].name ?? up!.name, say = (text: string) => set({ busy: { id, name, text } });
      try {
        if (down) {
          const f = down[1], parts: Uint8Array<ArrayBuffer>[] = [];
          say('받는 중');
          await pool(f.chunks, async (i) => {
            const s = await limit(fb.getPart(cfg, await partId(f.root, i)));
            if (!s) throw new Error('올린 파일 일부 없음 · 답지 다시 넣기 필요');
            parts[i] = fromB64(s);
          }, (k) => say(`받는 중 ${Math.round((k / f.chunks) * 100)}%`));
          const file = new File(parts, f.file, { type: 'application/pdf' });
          if (file.size !== f.size) throw new Error('받은 크기 다름 · 재시도 필요');
          // 받는 사이 뺀 답지면 넣지 않음
          if (files()[id]?.root === f.root && !files()[id].gone) await importBook(file, (n, t) => say(`정답 읽는 중 ${n}/${t}쪽`), f.subject, undefined, { id, name: f.name, root: f.root });
        } else {
          const b = up!, blob = await getFile(b.id);
          if (!blob) throw new Error('파일 없음');
          const root = b.up ?? (files()[b.id] ? undefined : b.root) ?? newRoot(), chunks = Math.ceil(blob.size / PART);
          if (!b.up) await saveBook({ ...b, up: root });
          say('다른 기기로 올리는 중');
          await pool(chunks, async (i) => limit(fb.putPart(cfg, await partId(root, i), await toB64(blob.slice(i * PART, (i + 1) * PART)), deviceId())), (k) => say(`다른 기기로 올리는 중 ${Math.round((k / chunks) * 100)}%`));
          ctx.update((d) => { (d.markFiles ??= {})[b.id] = { ...(files()[b.id]?.index ? { index: files()[b.id].index } : {}), name: b.name, file: b.file, size: blob.size, chunks, root, subject: b.subject ?? 'math', at: new Date().toISOString() }; });
          for (let w = 0; w < 50 && files()[b.id]?.root !== root; w++) await new Promise((r) => setTimeout(r, 40));
          await saveBook({ ...b, root, up: undefined });
        }
        set({ rev: snap.rev + 1 });
      } catch (e) {
        console.error('답지 연동 실패', e);
        failed.add(id);
        set({ errors: { ...snap.errors, [id]: why(e) } });
      }
      set({ busy: null });
    }
  } catch (e) { console.error('답지 연동 실패', e); }
  finally { running = false; set({ busy: null }); }
  if (again) { again = false; void runBookSync(ctx); }
}

/** 모든 기기에서 뺀다: 목록에서 지우면 다른 기기도 따라 빼고, 올린 조각은 비운다 */
export async function dropShared(id: string, ctx: Pick<SyncCtx, 'update'>) {
  const f = files()[id], cfg = getFbConfig();
  if (f) ctx.update((d) => { d.markFiles![id].gone = true; });
  await removeBook(id);
  set({ rev: snap.rev + 1 });
  if (f && cfg) {
    const fb = await import('./fb');
    void pool(f.chunks, async (i) => fb.clearPart(cfg, await partId(f.root, i), deviceId()), () => {}).catch((e) => console.warn('조각 비우기', e));
  }
}
