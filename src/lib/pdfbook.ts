// 교재 PDF 보관(이 기기 안 IndexedDB)과 그리기. 파일은 어디로도 올리지 않는다.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SubjectId } from '../types';
import { noteInfo } from './notebook';
import { bookKey, bookName, layoutOf, readAnswers, type AnswerGroup, type Seg, type TextPage } from './answers';

export interface BookFile { id: string; name: string; file: string; size: number; pages: number; groups: AnswerGroup[]; at: string; /** 처음 보는 답지라 추정으로 읽음 */ guess?: boolean; subject?: SubjectId; /** 올려 둔 곳의 열쇠. 있으면 다른 기기와 이어진 답지 */ root?: string; /** 올리는 중인 열쇠(멈췄다 이어 올리기) */ up?: string; /** 넣어 둔 목차의 열쇠 */ index?: string }

const DB = 'rime-books';
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('file'); };
    r.onsuccess = () => { r.result.onclose = () => { dbp = null; }; r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); };
    r.onerror = () => { dbp = null; rej(r.error); };
  }));
}
async function run<T>(stores: string[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(stores, mode), r = f(t);
    t.oncomplete = () => res(r.result);
    t.onabort = t.onerror = () => rej(t.error ?? r.error);
  });
}

export const listBooks = () => run<BookFile[]>(['meta'], 'readonly', (t) => t.objectStore('meta').getAll()).then((x) => x.sort((a, b) => a.at.localeCompare(b.at)));
export const getBook = (id: string) => run<BookFile | undefined>(['meta'], 'readonly', (t) => t.objectStore('meta').get(id));
export const saveBook = (b: BookFile) => run(['meta'], 'readwrite', (t) => t.objectStore('meta').put(b));
export const getFile = (id: string) => run<Blob | undefined>(['file'], 'readonly', (t) => t.objectStore('file').get(id));
export async function removeBook(id: string) {
  await closeDoc(id);
  await run(['meta', 'file'], 'readwrite', (t) => { t.objectStore('file').delete(id); return t.objectStore('meta').delete(id); });
}

async function load(blob: Blob): Promise<PDFDocumentProxy> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = workerUrl;
  // 큰 파일도 통째로 메모리에 올리지 않고 필요한 부분만 잘라 읽는다
  const range = new pdf.PDFDataRangeTransport(blob.size, null);
  let task: ReturnType<typeof pdf.getDocument> | undefined;
  range.requestDataRange = (begin: number, end: number) => {
    blob.slice(begin, end).arrayBuffer().then((b) => range.onDataRange(begin, new Uint8Array(b))).catch(() => void task?.destroy());
  };
  const base = new URL(`${import.meta.env.BASE_URL}pdfjs/`, window.location.href).href;
  task = pdf.getDocument({
    range, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144, verbosity: 0,
    cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`,
  });
  return task.promise;
}

// 마지막에 연 교재 하나만 열어 둔다(아이패드 메모리 절약)
let current: { id: string; doc: Promise<PDFDocumentProxy> } | null = null;
async function closeDoc(id?: string) {
  if (!current || (id && current.id !== id)) return;
  const d = current.doc; current = null;
  await d.then((x) => x.loadingTask.destroy()).catch(() => {});
}
function docOf(id: string): Promise<PDFDocumentProxy> {
  if (current?.id === id) return current.doc;
  void closeDoc();
  const doc = getFile(id).then((b) => { if (!b) throw new Error('파일 없음'); return load(b); });
  current = { id, doc };
  doc.catch(() => { if (current?.doc === doc) current = null; });
  return doc;
}

async function readText(doc: PDFDocumentProxy, onPage: (n: number, total: number) => void, signal?: AbortSignal): Promise<TextPage[]> {
  const out: TextPage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    if (signal?.aborted) throw new DOMException('취소', 'AbortError');
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 }), c = await page.getTextContent();
    const items: TextPage['items'] = [];
    for (const t of c.items) {
      if (!('str' in t) || !t.str.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
      const r = (n: number) => Math.round(n * 10) / 10;
      items.push({ s: t.str, x: r(x), y: r(y), h: r(Math.hypot(t.transform[2], t.transform[3])), w: r(t.width) });
    }
    out.push({ w: vp.width, h: vp.height, items });
    page.cleanup();
    if (i % 4 === 0 || i === doc.numPages) onPage(i, doc.numPages);
  }
  return out;
}

export async function importBook(file: File, onPage: (n: number, total: number) => void, subject: SubjectId, signal?: AbortSignal, from?: { id: string; name: string; root: string }): Promise<BookFile> {
  const doc = await load(file);
  try {
    const pages = await readText(doc, onPage, signal), groups = readAnswers(pages), layout = layoutOf(pages);
    const id = from?.id ?? bookKey(groups, layout, doc.numPages, file.size), old = await getBook(id);
    const b: BookFile = {
      id, name: from?.name ?? old?.name ?? bookName(layout, groups, file.name), file: file.name, size: file.size, pages: doc.numPages,
      groups: groups.length ? groups : old?.groups ?? [], ...(!groups.length && old?.index ? { index: old.index } : {}), ...(from ? { root: from.root } : {}), at: old?.at ?? new Date().toISOString(), ...(groups.length && !layout && !noteInfo(groups) ? { guess: true } : {}),
      // 규칙을 아는 교재는 과목이 정해져 있고, 나머지는 넣은 화면의 과목으로
      subject: noteInfo(groups)?.subject ?? (id === 'jnb' ? 'sci' : id.startsWith('kick') ? 'math' : subject),
    };
    await closeDoc(id);
    await run(['meta', 'file'], 'readwrite', (t) => { t.objectStore('file').put(new Blob([file], { type: 'application/pdf' }), id); return t.objectStore('meta').put(b); });
    void navigator.storage?.persist?.().catch(() => {});
    return b;
  } finally { await doc.loadingTask.destroy(); }
}

/** 한 쪽 또는 그 일부(해설 자리)를 canvas에 그린다. 취소 함수를 돌려준다 */
export function draw(id: string, canvas: HTMLCanvasElement, at: { p: number } & Partial<Seg>, cssWidth: number): { done: Promise<void>; cancel: () => void } {
  let stop = false, cancelTask = () => {};
  const done = (async () => {
    const doc = await docOf(id);
    const page = await doc.getPage(Math.min(Math.max(1, at.p), doc.numPages));
    if (stop) return;
    const full = page.getViewport({ scale: 1 }), crop = !!at.x1 && at.x1 > (at.x0 ?? 0);
    const x0 = crop ? at.x0! : 0, y0 = crop ? at.y0! : 0, w = crop ? at.x1! - x0 : full.width, h = crop ? at.y1! - y0 : full.height;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // 아이패드 canvas 한도(약 1,600만 화소)를 넘지 않게
    const scale = Math.min((cssWidth / w) * dpr, Math.sqrt(12e6 / (w * h)));
    // 다 그린 뒤 한 번에 바꿔 깜빡임을 없앤다
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(w * scale)); off.height = Math.max(1, Math.round(h * scale));
    const task = page.render({ canvas: off, viewport: page.getViewport({ scale, offsetX: -x0 * scale, offsetY: -y0 * scale }) });
    cancelTask = () => task.cancel();
    await task.promise;
    if (!stop) {
      canvas.width = off.width; canvas.height = off.height;
      canvas.getContext('2d')!.drawImage(off, 0, 0);
    }
    off.width = off.height = 0;
    page.cleanup();
  })().catch((e) => { if (!stop) throw e; });
  return { done, cancel: () => { stop = true; cancelTask(); } };
}
