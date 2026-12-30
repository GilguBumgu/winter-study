// 기기 간 실시간 동기화(아이패드·폰·PC) — Firebase Firestore
// - '동기화 코드'가 열쇠: 코드의 해시가 문서 이름이라, 코드를 모르면 찾을 수도 읽을 수도 없다
// - 바뀌면 1초 뒤 올리고(버전 번호로 충돌 확인), 다른 기기는 onSnapshot으로 즉시 받는다
// - 두 기기가 동시에 고쳤으면 3-way 병합(merge.ts)
// - 같은 코드로 '받은편지함'(inbox)도 지켜본다: 캘린더 AI·Claude가 보낸 일정·소식·진도를 반영
import { useSyncExternalStore } from 'react';
import { deepEqual, merge3 } from './merge';
import { createInitialState, normalizeState } from '../storage';
import { deviceId, deviceName } from './device';
import { getFbConfig, packFb, setFbConfig, type FbConfig } from './fbconfig';
import { applyInboxItem, parseInbox } from './inbox';
import { studyDay } from './studyday';
import type { AppState } from '../types';
import type { InboxDoc } from './fb';

export { deviceName };
/** 기록을 지우고 새로 연 뒤 보여 줄 안내 */
const CUT_KEY = 'winter-study:cut-msg';
const CFG_KEY = 'winter-study:sync2';
const BASE_KEY = 'winter-study:sync2-base';
const PUSH_DELAY = 1000;

/** seenKick: 다시 연결할 때 남아 있던 '끊기' 표시(그 뒤에 새로 끊은 것만 따른다) */
interface Cfg { code: string; rev: number; seenKick?: number }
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
  lastSyncAt: null, error: cfg ? null : localStorage.getItem(CUT_KEY), device: deviceId(), remoteDevice: null, inboxId: null, pending: [],
};
localStorage.removeItem(CUT_KEY);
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
/** 지금 앱 상태와 동기화 여부(화면 밖에서 도는 답지 연동용) */
export const currentState = () => getState?.() ?? null;
export const syncOn = () => !!cfg;

export function onLocalChange(s: AppState) {
  if (!cfg || s === lastApplied) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void push(), PUSH_DELAY);
}

const fbmod = () => import('./fb');
function need(): FbConfig {
  const c = getFbConfig();
  if (!c) throw new Error('Firebase 설정 없음 · 아래에 붙여 넣기');
  return c;
}
function errText(e: unknown): string {
  const m = (e as { code?: string; message?: string });
  if (m?.code === 'unavailable' || !navigator.onLine) return 'offline';
  if (m?.code === 'permission-denied') return 'Firebase 보안 규칙 차단 · 규칙 확인 필요';
  if (m?.code === 'not-found' || /database .* does not exist|NOT_FOUND/i.test(m?.message ?? '')) return 'Firestore 데이터베이스 없음 · Firebase 콘솔에서 생성 필요';
  return m?.message ?? String(e);
}
function fail(e: unknown) {
  const t = errText(e);
  set({ status: t === 'offline' ? 'offline' : 'error', error: t === 'offline' ? null : t });
}
const done = (remoteDevice?: string | null) =>
{
  set({ status: 'ok', error: null, lastSyncAt: Date.now(), ...(remoteDevice !== undefined ? { remoteDevice } : {}) });
  touchSoon();
};
const localDirty = () => !!getState && JSON.stringify(getState()) !== baseStr;

// ---------- 연결된 기기 ----------
const SEEN_EVERY = 3600_000;
/** 이 기기를 목록에 올리고 마지막 접속을 적는다(1시간에 한 번) */
function touchDevice() {
  if (!cfg || !getState || !applyState || snap.status !== 'ok') return;
  const cur = getState(), me = cur.devices?.[snap.device], now = Date.now();
  if (me && !me.kicked && !me.left && now - me.lastSeen < SEEN_EVERY) return;
  const next = structuredClone(cur);
  const { kicked: _k, left: _l, ...old } = me ?? { joinedAt: now, lastSeen: now };
  void _k; void _l;
  (next.devices ??= {})[snap.device] = { ...old, ...(me?.kicked ? { joinedAt: now } : {}), lastSeen: now };
  applyState(next);
}
let touchTimer: number | undefined;
function touchSoon() { window.clearTimeout(touchTimer); touchTimer = window.setTimeout(touchDevice, 800); }

/** 다른 기기에서 끊었거나 코드가 바뀌었으면 이 기기의 동기화를 끈다. 이 기기 데이터는 남는다 */
function cutOff(msg: string) { stopLocal(); set({ error: msg }); notify?.(msg); }
const isMoved = (x: unknown) => !!x && typeof x === 'object' && (x as { moved?: boolean }).moved === true;
/** 이 기기에 저장된 앱 정보를 지우고 처음 상태로 다시 연다(직접 넣은 배경 소리 파일은 남김) */
function wipeLocal(msg: string) {
  stopLocal();
  applyState?.(createInitialState()); // 닫힐 때 옛 기록이 다시 저장되지 않게 먼저 바꾼다
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('winter-study:') && k !== 'winter-study:v1' && k !== 'winter-study:theme' && k !== 'winter-study:fb-emulator') localStorage.removeItem(k);
  }
  try { indexedDB.deleteDatabase('rime-books'); } catch { /* 없음 */ }
  localStorage.setItem(CUT_KEY, msg);
  location.reload();
}
const MOVED_MSG = '동기화 코드 변경으로 연결 끊김 · 새 코드로 재연결 필요';

/** 이 기기에 저장된 변경을 모두 올릴 때까지 기다린다 */
async function flush(): Promise<void> {
  window.clearTimeout(pushTimer);
  for (let i = 0; i < 40 && cfg; i++) {
    if (!busy && !localDirty() && snap.status === 'ok') return;
    if (!busy) await syncNow();
    if (snap.status === 'offline' || snap.status === 'error') break;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!cfg || localDirty() || snap.status !== 'ok') throw new Error('인터넷 연결 확인 후 재시도');
}

/** 모든 연결을 끊고 새 코드로 옮긴다. 옛 코드 자리는 비워서 더는 읽을 수 없게 한다. 돌려주는 값: 옛 자리를 비웠는지 */
export async function rotateCode(wipe = false): Promise<boolean> {
  if (!cfg || !sid || !getState || !applyState) throw new Error('동기화 꺼짐');
  await flush();
  const fb = await fbmod();
  const old = { sid, iid, rev: cfg.rev };
  const code = newCode(), now = Date.now();
  const next = structuredClone(getState());
  next.devices = { [snap.device]: { ...(next.devices?.[snap.device]?.name ? { name: next.devices[snap.device].name } : {}), joinedAt: now, lastSeen: now } };
  const body = JSON.stringify(next);
  const r = await withTimeout(fb.pushSpace(need(), await spaceIdOf(code), 0, body, snap.device));
  if (!r.ok) throw new Error('새 코드 생성 실패 · 재시도 필요');
  stopWatch();
  cfg = { code, rev: r.rev }; saveCfg(); saveBase(body);
  await ids(code);
  lastApplied = next; applyState(next);
  set({ code, error: null }); done(snap.device);
  void watch();
  for (let i = 0; i < 5; i++) {
    try {
      const x = await withTimeout(fb.pushSpace(need(), old.sid, old.rev, JSON.stringify(wipe ? { moved: true, wipe: true } : { moved: true }), snap.device));
      if (x.ok) {
        if (wipe && old.iid) await withTimeout(fb.clearInbox(need(), old.iid)).catch((e) => console.warn('inbox', e));
        return true;
      }
      old.rev = x.rev;
    } catch { /* 다시 */ }
  }
  return false;
}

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
  try { parsed = JSON.parse(data); } catch { throw new Error('서버 데이터 읽기 실패'); }
  if (isMoved(parsed)) {
    if ((parsed as { wipe?: boolean }).wipe === true) wipeLocal('다른 기기에서 연결 해제 · 이 기기 기록 삭제됨 · 새 QR로 재연결 가능');
    else cutOff(MOVED_MSG);
    return;
  }
  const remote = normalizeState(parsed);
  if (!remote) throw new Error('서버 데이터 형식 오류');
  const kick = remote.devices?.[snap.device]?.kicked;
  if (kick && kick !== cfg.seenKick) {
    // 끊긴 것을 다른 기기 목록에 알리고 끝낸다(실패해도 연결은 끊음)
    const at = sid;
    const bye = structuredClone(remote); bye.devices![snap.device].left = Date.now();
    cutOff('다른 기기에서 연결 해제됨 · 이 기기 기록은 유지');
    if (at) void fbmod().then((fb) => fb.pushSpace(need(), at, rev, JSON.stringify(bye), snap.device)).catch(() => {});
    return;
  }
  cfg.rev = rev; saveCfg();
  if (!localDirty()) {
    const same = deepEqual({ ...remote, devices: null }, { ...getState(), devices: null }); // 접속 시각만 바뀐 건 알리지 않음
    applyRemote(remote);
    done(device);
    if (device !== snap.device && !same) notify?.(`${deviceName(device) || '다른 기기'} 변경 반영됨`);
    return;
  }
  const cur = getState();
  const base = baseStr ? (JSON.parse(baseStr) as AppState) : null;
  const merged = base ? merge3(base, cur, remote) : remote;
  applyRemote(merged);
  if (!deepEqual(merged, remote)) { saveBase(JSON.stringify(remote)); again = true; }
  done(device);
  if (fromConflict || device !== snap.device) notify?.(`${deviceName(device) || '다른 기기'} 변경과 병합됨`);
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
    // 옛 버전으로 열려 있던 기기가 놓친 답지 목록 다시 반영
    if ((getState?.().settings.inboxMode ?? 'auto') === 'auto') void fb.missedAnswers(c, iid).then(async (xs) => { for (const x of xs) await applyInboxDoc(x); }).catch((e) => console.warn('answers', e));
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
      notify?.(`받은 항목 반영 실패: ${(e as Error).message}`);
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
  if (snap.status !== 'ok') { const err = snap.error ?? '인터넷 연결 확인'; stopLocal(); throw new Error(err); }
  void watch();
  return code;
}

/** 서버가 응답이 없을 때 버튼이 멈춘 것처럼 보이지 않게 */
function withTimeout<T>(p: Promise<T>, ms = 15000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('서버 응답 없음 · 인터넷 확인 후 재시도')), ms))]);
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
    throw new Error(t === 'offline' ? '인터넷 연결 없음' : t);
  }
}

export async function join(code: string): Promise<void> {
  const fb = await fbmod();
  const sp = await spaceIdOf(code);
  const d = await withTimeout(fb.readSpace(need(), sp)).catch((e) => { const t = errText(e); throw new Error(t === 'offline' ? '인터넷 연결 없음' : t); });
  const parsed: unknown = d && JSON.parse(d.data);
  if (isMoved(parsed)) throw new Error('옛 코드 · 연결된 기기에서 새 코드 확인');
  const remote = d && normalizeState(parsed);
  if (!d || !remote) throw new Error('데이터 없음 · 코드 확인');
  cfg = { code, rev: d.rev, seenKick: remote.devices?.[snap.device]?.kicked };
  saveCfg();
  await ids(code);
  set({ enabled: true, code, error: null });
  applyRemote(remote);
  done(d.device ?? null);
  void watch();
}

function stopLocal() {
  cfg = null; saveCfg(); saveBase(null);
  window.clearTimeout(pushTimer); window.clearTimeout(touchTimer);
  again = false;
  stopWatch();
  sid = null; iid = null;
  set({ enabled: false, code: null, status: 'off', error: null, lastSyncAt: null, remoteDevice: null, inboxId: null, pending: [] });
}
/** 이 기기 연결 끊기: 목록에서도 빼고(안 되면 그냥) 끈다 */
export async function disconnect(): Promise<void> {
  try {
    if (cfg && sid && getState) {
      await withTimeout(flush(), 5000);
      const next = structuredClone(getState());
      if (next.devices) delete next.devices[snap.device];
      const fb = await fbmod();
      if (cfg && sid) await withTimeout(fb.pushSpace(need(), sid, cfg.rev, JSON.stringify(next), snap.device), 5000);
    }
  } catch { /* 오프라인이어도 이 기기는 끊는다 */ }
  stopLocal();
}

// ---------- 생명주기 ----------
let started = false;
async function start() {
  if (!cfg || !getState) return;
  if (!getFbConfig()) { set({ status: 'error', error: 'Firebase 설정 없음' }); return; }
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
  if (!iid) throw new Error('기기 간 동기화 켜기 필요');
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
