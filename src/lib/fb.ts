// Firestore 접근(필요할 때만 불러오는 모듈 — 첫 화면을 무겁게 하지 않음)
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  addDoc, getDocs, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocFromServer, getFirestore, onSnapshot, query, runTransaction, serverTimestamp, setDoc,
  updateDoc, where, type Firestore, type Unsubscribe,
} from 'firebase/firestore';
import type { FbConfig } from './fbconfig';

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let usedKey = '';

export function getDb(cfg: FbConfig): Firestore {
  const key = `${cfg.projectId}:${cfg.apiKey}`;
  if (db && usedKey === key) return db;
  app = initializeApp(cfg, `ws-${Date.now()}`);
  db = getFirestore(app);
  usedKey = key;
  // 테스트용: 에뮬레이터 주소가 저장돼 있으면 거기로
  const emu = localStorage.getItem('winter-study:fb-emulator');
  if (emu) { const [h, p] = emu.split(':'); connectFirestoreEmulator(db, h, Number(p)); }
  return db;
}

export interface SpaceDoc { rev: number; data: string; device?: string }

export async function readSpace(cfg: FbConfig, sid: string): Promise<SpaceDoc | null> {
  const s = await getDoc(doc(getDb(cfg), 'spaces', sid));
  return s.exists() ? (s.data() as SpaceDoc) : null;
}

/** base 버전일 때만 덮어씀. 다르면 서버 내용을 돌려줌 */
export async function pushSpace(cfg: FbConfig, sid: string, base: number, data: string, device: string): Promise<{ ok: true; rev: number } | { ok: false; rev: number; data: string; device?: string }> {
  const ref = doc(getDb(cfg), 'spaces', sid);
  return runTransaction(getDb(cfg), async (tx) => {
    const cur = await tx.get(ref);
    const rev = cur.exists() ? (cur.data().rev as number) : 0;
    if (rev !== base && cur.exists()) {
      const d = cur.data() as SpaceDoc;
      return { ok: false as const, rev, data: d.data, device: d.device };
    }
    tx.set(ref, { rev: rev + 1, data, device, updatedAt: serverTimestamp() });
    return { ok: true as const, rev: rev + 1 };
  });
}

/** 답지 PDF 조각 하나를 올린다. 이미 있으면(올리다 멈춘 것) 그대로 둔다 */
export async function putPart(cfg: FbConfig, sid: string, data: string, device: string) {
  const ref = doc(getDb(cfg), 'spaces', sid), cur = await getDocFromServer(ref);
  if (cur.exists() && (cur.data() as SpaceDoc).data) return;
  await setDoc(ref, { rev: (cur.exists() ? (cur.data() as SpaceDoc).rev : 0) + 1, data, device, updatedAt: serverTimestamp() });
}
export async function getPart(cfg: FbConfig, sid: string): Promise<string | null> {
  const s = await getDocFromServer(doc(getDb(cfg), 'spaces', sid));
  return s.exists() ? (s.data() as SpaceDoc).data || null : null;
}
/** 지우기는 규칙이 막고 있어서 내용을 비운다 */
export async function clearPart(cfg: FbConfig, sid: string, device: string) {
  const ref = doc(getDb(cfg), 'spaces', sid), cur = await getDocFromServer(ref);
  if (cur.exists() && (cur.data() as SpaceDoc).data) await setDoc(ref, { rev: (cur.data() as SpaceDoc).rev + 1, data: '', device, updatedAt: serverTimestamp() });
}

export function watchSpace(cfg: FbConfig, sid: string, cb: (d: SpaceDoc | null) => void, err: (e: Error) => void): Unsubscribe {
  return onSnapshot(doc(getDb(cfg), 'spaces', sid), (s) => { if (!s.metadata.hasPendingWrites) cb(s.exists() ? (s.data() as SpaceDoc) : null); }, err);
}

export interface InboxDoc { id: string; type: string; text?: string; payload?: unknown; from?: string; status?: string; at?: string }

export function watchInbox(cfg: FbConfig, iid: string, cb: (items: InboxDoc[]) => void, err: (e: Error) => void): Unsubscribe {
  const q = query(collection(getDb(cfg), 'inbox', iid, 'items'), where('status', '==', 'new'));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InboxDoc, 'id'>) }))), err);
}

/** 옛 버전 앱이 몰라서 실패로 표시한 답지 목록 */
export async function missedAnswers(cfg: FbConfig, iid: string): Promise<InboxDoc[]> {
  const s = await getDocs(query(collection(getDb(cfg), 'inbox', iid, 'items'), where('type', '==', 'answers')));
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InboxDoc, 'id'>) })).filter((x) => x.status === 'error');
}

export async function markInbox(cfg: FbConfig, iid: string, id: string, status: string) {
  await updateDoc(doc(getDb(cfg), 'inbox', iid, 'items', id), { status, appliedAt: new Date().toISOString() });
}

/** 앱 수정 요청(Claude가 읽고 앱을 고쳐서 올림). status: new → working → done | error */
export interface RequestDoc { id: string; text: string; at: string; status: string; appliedAt?: string; from?: string }

export async function sendRequest(cfg: FbConfig, iid: string, text: string, from: string) {
  await addDoc(collection(getDb(cfg), 'inbox', iid, 'items'), {
    type: 'request', text: JSON.stringify({ text }), from, status: 'new', at: new Date().toISOString(),
  });
}

export function watchRequests(cfg: FbConfig, iid: string, cb: (items: RequestDoc[]) => void, err: (e: Error) => void): Unsubscribe {
  const q = query(collection(getDb(cfg), 'inbox', iid, 'items'), where('type', '==', 'request'));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => {
    const x = d.data() as { text?: string; at?: string; status?: string; appliedAt?: string; from?: string };
    let text = x.text ?? '';
    try { text = (JSON.parse(text) as { text?: string }).text ?? text; } catch { /* 글 그대로 */ }
    return { id: d.id, text, at: x.at ?? '', status: x.status ?? 'new', appliedAt: x.appliedAt, from: x.from };
  }).sort((a, b) => (a.at < b.at ? 1 : -1))), err);
}

/** 받은편지함을 비운다(코드를 바꾸며 옛 정보를 지울 때) */
export async function clearInbox(cfg: FbConfig, iid: string) {
  const s = await getDocs(collection(getDb(cfg), 'inbox', iid, 'items'));
  await Promise.all(s.docs.map((d) => deleteDoc(d.ref)));
}

export async function deleteRequest(cfg: FbConfig, iid: string, id: string) {
  await deleteDoc(doc(getDb(cfg), 'inbox', iid, 'items', id));
}
