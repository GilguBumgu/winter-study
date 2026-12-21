// 기기 간 실시간 동기화(아이패드·폰·PC) — Firebase Firestore
// - '동기화 코드'가 열쇠: 코드의 해시가 문서 이름이라, 코드를 모르면 찾을 수도 읽을 수도 없다
// - 바뀌면 1초 뒤 올리고(버전 번호로 충돌 확인), 다른 기기는 onSnapshot으로 즉시 받는다
// - 두 기기가 동시에 고쳤으면 3-way 병합(merge.ts)
// - 같은 코드로 '받은편지함'(inbox)도 지켜본다: 캘린더 AI·Claude가 보낸 일정·소식·진도를 반영
import { useSyncExternalStore } from 'react';
import { deepEqual, merge3 } from './merge';
import { normalizeState } from '../storage';
import { deviceId, deviceName } from './device';
import { getFbConfig, packFb, setFbConfig, type FbConfig } from './fbconfig';
import { applyInboxItem, parseInbox } from './inbox';
import { studyDay } from './studyday';
import type { AppState } from '../types';
import type { InboxDoc } from './fb';

export { deviceName };
const CFG_KEY = 'winter-study:sync2';
const BASE_KEY = 'winter-study:sync2-base';
const PUSH_DELAY = 1000;

interface Cfg { code: string; rev: number }
export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error';
export interface SyncSnap {
  enabled: boolean;
  configured: boolean;
  code: string | null;
  status: SyncStatus;
  lastSyncAt: number | null;
  error: string | null;
  device: string;
  remoteDevice: string | null;
  inboxId: string | null;
  pending: InboxDoc[];
}

// ---------- 코드 ----------
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(r, (b) => ALPHA[b % ALPHA.length]).join('');
}
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const prettyCode = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c;
export const isCodeShape = (c: string) => c.length === 24 && [...c].every((ch) => ALPHA.includes(ch));
export function joinLink(code: string): string {
  const fb = getFbConfig();
  return `${location.origin}${import.meta.env.BASE_URL}#/settings?sync=${code}${fb ? `&fb=${packFb(fb)}` : ''}`;
}
async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
export const spaceIdOf = (code: string) => sha(`winter-study:space:${code}`);
export const inboxIdOf = (code: string) => sha(`winter-study:inbox:${code}`);

// ---------- 상태 ----------
function readCfg(): Cfg | null {
  try { const c = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null'); return c?.code ? c : null; } catch { return null; }
}
let cfg: Cfg | null = readCfg();
let baseStr: string | null = localStorage.getItem(BASE_KEY);
let sid: string | null = null;
let iid: string | null = null;

let snap: SyncSnap = {
  enabled: !!cfg, configured: !!getFbConfig(), code: cfg?.code ?? null, status: cfg ? 'syncing' : 'off',
  lastSyncAt: null, error: null, device: deviceId(), remoteDevice: null, inboxId: null, pending: [],
};
const listeners = new Set<() => void>();
const set = (p: Partial<SyncSnap>) => { snap = { ...snap, ...p }; listeners.forEach((l) => l()); };
export function useSync(): SyncSnap {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snap);
}
export function refreshConfigured() { set({ configured: !!getFbConfig() }); }

function saveCfg() { if (cfg) localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); else localStorage.removeItem(CFG_KEY); }
function saveBase(s: string | null) {
  baseStr = s;
  try { if (s == null) localStorage.removeItem(BASE_KEY); else localStorage.setItem(BASE_KEY, s); } catch { /* 공간 부족 */ }
}

// ---------- 스토어 연결 ----------
let getState: (() => AppState) | null = null;
let applyState: ((s: AppState) => void) | null = null;
let notify: ((msg: string) => void) | null = null;
let lastApplied: AppState | null = null;

export function attachStore(get: () => AppState, apply: (s: AppState) => void, toast: (m: string) => void) {
  getState = get; applyState = apply; notify = toast;
  void start();
}
function applyRemote(s: AppState) { lastApplied = s; saveBase(JSON.stringify(s)); applyState?.(s); }

let pushTimer: number | undefined;
export function onLocalChange(s: AppState) {
  if (!cfg || s === lastApplied) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void push(), PUSH_DELAY);
}

const fbmod = () => import('./fb');
function need(): FbConfig {
  const c = getFbConfig();
  if (!c) throw new Error('Firebase 설정이 아직 없어요. 아래에 붙여 넣어 주세요.');
  return c;
}
function errText(e: unknown): string {
  const m = (e as { code?: string; message?: string });
  if (m?.code === 'unavailable' || !navigator.onLine) return 'offline';
  if (m?.code === 'permission-denied') return 'Firebase 보안 규칙이 막고 있어요. 안내대로 규칙을 붙여 넣었는지 확인해 주세요.';
  if (m?.code === 'not-found' || /database .* does not exist|NOT_FOUND/i.test(m?.message ?? '')) return 'Firestore 데이터베이스가 아직 없어요. Firebase 콘솔에서 Firestore Database를 만들어 주세요.';
  return m?.message ?? String(e);
}
function fail(e: unknown) {
  const t = errText(e);
  set({ status: t === 'offline' ? 'offline' : 'error', error: t === 'offline' ? null : t });
}
const done = (remoteDevice?: string | null) =>
  set({ status: 'ok', error: null, lastSyncAt: Date.now(), ...(remoteDevice !== undefined ? { remoteDevice } : {}) });
const localDirty = () => !!getState && JSON.stringify(getState()) !== baseStr;

let busy = false;
let again = false;

async function push(): Promise<void> {
  if (!cfg || !getState || !sid) return;
  if (busy) { again = true; return; }
  const st = getState();
  const body = JSON.stringify(st);
  if (body === baseStr) return;
  busy = true; set({ status: 'syncing' });
  try {
    const fb = await fbmod();
    const r = await fb.pushSpace(need(), sid, cfg.rev, body, snap.device);
    if (r.ok) {
      cfg.rev = r.rev; saveCfg(); saveBase(body);
      done(snap.device);
    } else {
      await mergeIn(r.rev, r.data, r.device ?? null, true);
    }
  } catch (e) { fail(e); }
  finally {
    busy = false;
    if ((again || localDirty()) && snap.status === 'ok') { again = false; void push(); }
  }
}

/** 서버 버전을 받아 반영(이 기기에 안 올린 변경이 있으면 병합) */
async function mergeIn(rev: number, data: string, device: string | null, fromConflict = false) {
  if (!cfg || !getState) return;
  let parsed: unknown;
  try { parsed = JSON.parse(data); } catch { throw new Error('서버 데이터를 읽지 못했어요.'); }
  const remote = normalizeState(parsed);
  if (!remote) throw new Error('서버 데이터 형식이 맞지 않아요.');
  cfg.rev = rev; saveCfg();
  if (!localDirty()) {
    applyRemote(remote);
    done(device);
    if (device !== snap.device) notify?.(`${deviceName(device) || '다른 기기'}의 변경을 받았어요.`);
    return;
  }
  const cur = getState();
  const base = baseStr ? (JSON.parse(baseStr) as AppState) : null;
  const merged = base ? merge3(base, cur, remote) : remote;
  applyRemote(merged);
  if (!deepEqual(merged, remote)) { saveBase(JSON.stringify(remote)); again = true; }
  done(device);
  if (fromConflict || device !== snap.device) notify?.(`${deviceName(device) || '다른 기기'}에서 바꾼 내용과 합쳤어요.`);
  if (again) { again = false; window.setTimeout(() => void push(), 50); }
}

export async function syncNow(): Promise<void> {
  if (!cfg || !sid) return;
  set({ error: null });
  if (localDirty()) return push();
  try {
    const fb = await fbmod();
    const d = await fb.readSpace(need(), sid);
    if (!d) { cfg.rev = 0; saveCfg(); saveBase(null); return push(); }
    if (d.rev !== cfg.rev) await mergeIn(d.rev, d.data, d.device ?? null);
    else done();
  } catch (e) { fail(e); }
}

// ---------- 실시간 구독 ----------
let unsubs: (() => void)[] = [];
function stopWatch() { unsubs.forEach((u) => u()); unsubs = []; }

async function watch() {
  if (!cfg || !sid || !iid) return;
  stopWatch();
  try {
    const fb = await fbmod();
    const c = need();
    unsubs.push(fb.watchSpace(c, sid, (d) => {
      if (!cfg) return;
      if (!d) { if (cfg.rev > 0) { cfg.rev = 0; saveCfg(); saveBase(null); void push(); } return; }
      if (d.rev > cfg.rev && !busy) mergeIn(d.rev, d.data, d.device ?? null).catch(fail);
      else if (d.rev === cfg.rev) done();
    }, fail));
    unsubs.push(fb.watchInbox(c, iid, (items) => { void handleInbox(items); }, (e) => console.warn('inbox', e)));
  } catch (e) { fail(e); }
}

async function handleInbox(all: InboxDoc[]) {
  if (!getState || !iid) return;
  // 수정 요청은 앱이 반영하는 게 아니라 Claude가 읽어 가는 것 → 건드리지 않음
  const items = all.filter((x) => x.type !== 'request');
  const mode = getState().settings.inboxMode ?? 'auto';
  if (mode === 'review') { set({ pending: items }); return; }
  set({ pending: [] });
  for (const it of items) await applyInboxDoc(it);
}

/** 받은편지함 한 건 반영 */
export async function applyInboxDoc(it: InboxDoc, status: 'applied' | 'ignored' = 'applied') {
  if (!getState || !applyState || !iid) return;
  const fb = await fbmod();
  if (status === 'applied') {
    try {
      const item = parseInbox(it.id, it.type, it.text ?? it.payload, { from: it.from, at: it.at });
      const next = structuredClone(getState());
      const msg = applyInboxItem(next, item, studyDay(Date.now()));
      applyState(next);
      notify?.(msg);
    } catch (e) {
      notify?.(`받은 항목을 반영하지 못했어요: ${(e as Error).message}`);
      await fb.markInbox(need(), iid, it.id, 'error').catch(() => {});
      return;
    }
  }
  await fb.markInbox(need(), iid, it.id, status).catch((e) => console.warn(e));
  set({ pending: snap.pending.filter((x) => x.id !== it.id) });
}

// ---------- 켜기/끄기 ----------
async function ids(code: string) { sid = await spaceIdOf(code); iid = await inboxIdOf(code); set({ inboxId: iid }); }

export async function startNew(): Promise<string> {
  if (!getState) throw new Error('준비 중');
  need();
  const code = newCode();
  cfg = { code, rev: 0 };
  saveCfg(); saveBase(null);
  await ids(code);
  set({ enabled: true, code, status: 'syncing', error: null });
  await push();
  if (snap.status !== 'ok') { const err = snap.error ?? '인터넷 연결을 확인해 주세요.'; stopLocal(); throw new Error(err); }
  void watch();
  return code;
}

/** 서버가 응답이 없을 때 버튼이 멈춘 것처럼 보이지 않게 */
function withTimeout<T>(p: Promise<T>, ms = 15000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('서버가 응답하지 않아요. 인터넷 연결을 확인하고 다시 눌러 주세요.')), ms))]);
}

/** 코드 칸에 코드 또는 연결 링크(QR 내용)를 넣어도 되게: { code, fb } */
export function parseJoinInput(raw: string): { code: string; fb: string | null } {
  const t = raw.trim();
  const m = t.match(/[?&]sync=([^&#\s]+)/);
  if (m) {
    const q = new URLSearchParams(t.slice(t.indexOf('?') + 1));
    return { code: normalizeCode(decodeURIComponent(m[1])), fb: q.get('fb') };
  }
  return { code: normalizeCode(t), fb: null };
}

export async function peek(code: string, fbc?: FbConfig | null): Promise<{ rev: number; device?: string } | null> {
  if (fbc) setFbConfig(fbc);
  refreshConfigured();
  try {
    const fb = await fbmod();
    const d = await withTimeout(fb.readSpace(need(), await spaceIdOf(code)));
    return d ? { rev: d.rev, device: d.device } : null;
  } catch (e) {
    const t = errText(e);
    throw new Error(t === 'offline' ? '인터넷에 연결되어 있지 않아요.' : t);
  }
}

export async function join(code: string): Promise<void> {
  const fb = await fbmod();
  const sp = await spaceIdOf(code);
  const d = await withTimeout(fb.readSpace(need(), sp)).catch((e) => { const t = errText(e); throw new Error(t === 'offline' ? '인터넷에 연결되어 있지 않아요.' : t); });
  const remote = d && normalizeState(JSON.parse(d.data));
  if (!d || !remote) throw new Error('이 코드로 저장된 데이터가 없어요. 코드를 다시 확인해 주세요.');
  cfg = { code, rev: d.rev };
  saveCfg();
  await ids(code);
  set({ enabled: true, code, error: null });
  applyRemote(remote);
  done(d.device ?? null);
  void watch();
}

function stopLocal() {
  cfg = null; saveCfg(); saveBase(null);
  window.clearTimeout(pushTimer);
  stopWatch();
  sid = null; iid = null;
  set({ enabled: false, code: null, status: 'off', error: null, lastSyncAt: null, remoteDevice: null, inboxId: null, pending: [] });
}
export function disconnect() { stopLocal(); }

// ---------- 생명주기 ----------
let started = false;
async function start() {
  if (!cfg || !getState) return;
  if (!getFbConfig()) { set({ status: 'error', error: 'Firebase 설정이 없어요.' }); return; }
  await ids(cfg.code);
  void watch();
  void syncNow();
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', () => {
    if (!cfg) return;
    if (document.visibilityState === 'visible') void syncNow();
    else { window.clearTimeout(pushTimer); void push(); }
  });
  window.addEventListener('online', () => { if (cfg) { void watch(); void syncNow(); } });
}

// ---------- 앱 수정 요청 ----------
export type { RequestDoc } from './fb';
export async function sendAppRequest(text: string) {
  if (!iid) throw new Error('기기 간 동기화를 먼저 켜 주세요.');
  const fb = await fbmod();
  await fb.sendRequest(need(), iid, text.trim(), deviceName(deviceId()));
}
export async function removeAppRequest(id: string) {
  if (!iid) return;
  const fb = await fbmod();
  await fb.deleteRequest(need(), iid, id);
}
export async function watchAppRequests(cb: (items: import('./fb').RequestDoc[]) => void): Promise<() => void> {
  if (!iid) return () => {};
  const fb = await fbmod();
  return fb.watchRequests(need(), iid, cb, (e) => console.warn('requests', e));
}
/** Claude(예약 작업)에게 줄 연결 정보: 프로젝트·공개 키·수신함 주소(동기화 코드 자체는 넣지 않음) */
export function claudeLink(): string | null {
  const c = getFbConfig();
  if (!c || !iid) return null;
  return JSON.stringify({ projectId: c.projectId, apiKey: c.apiKey, inbox: iid });
}
