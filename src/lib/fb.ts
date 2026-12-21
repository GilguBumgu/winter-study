// Firestore 접근(필요할 때만 불러오는 모듈 — 첫 화면을 무겁게 하지 않음)
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  collection, connectFirestoreEmulator, doc, getDoc, getFirestore, onSnapshot, query, runTransaction, serverTimestamp,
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

export function watchSpace(cfg: FbConfig, sid: string, cb: (d: SpaceDoc | null) => void, err: (e: Error) => void): Unsubscribe {
  return onSnapshot(doc(getDb(cfg), 'spaces', sid), (s) => { if (!s.metadata.hasPendingWrites) cb(s.exists() ? (s.data() as SpaceDoc) : null); }, err);
}

export interface InboxDoc { id: string; type: string; text?: string; payload?: unknown; from?: string; status?: string; at?: string }

export function watchInbox(cfg: FbConfig, iid: string, cb: (items: InboxDoc[]) => void, err: (e: Error) => void): Unsubscribe {
  const q = query(collection(getDb(cfg), 'inbox', iid, 'items'), where('status', '==', 'new'));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InboxDoc, 'id'>) }))), err);
}

export async function markInbox(cfg: FbConfig, iid: string, id: string, status: string) {
  await updateDoc(doc(getDb(cfg), 'inbox', iid, 'items', id), { status, appliedAt: new Date().toISOString() });
}
