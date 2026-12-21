// 기기 간 동기화(아이패드·폰·PC). 서버는 영어 숙제 앱과 같은 Supabase 프로젝트의 ws_sync 테이블.
// - '동기화 코드'가 열쇠: 같은 코드를 넣은 기기끼리 같은 데이터를 본다(서버엔 해시만 저장)
// - 바뀌면 1초 뒤 올리고, 다른 기기엔 실시간 채널로 "새 버전 있음"만 알린다(데이터는 RPC로만 오감)
// - 실시간 채널이 끊겨도 화면이 켜져 있는 동안 15초마다, 앱으로 돌아올 때마다 확인
// - 두 기기가 동시에 고쳤으면 3-way 병합(merge.ts)
import { useSyncExternalStore } from 'react';
import { SB_ANON, SB_URL } from './academy';
import { deepEqual, merge3 } from './merge';
import { normalizeState } from '../storage';
import type { AppState } from '../types';

const CFG_KEY = 'winter-study:sync';
const BASE_KEY = 'winter-study:sync-base';
const PUSH_DELAY = 1000;
const POLL_MS = 15_000;

interface Cfg { code: string; rev: number; device: string }
export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error';
export interface SyncSnap {
  enabled: boolean;
  code: string | null;
  status: SyncStatus;
  lastSyncAt: number | null;
  error: string | null;
  device: string;
  remoteDevice: string | null;
}

// ---------- 코드 ----------
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O, 1/I/L 제외
export function newCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(r, (b) => ALPHA[b % ALPHA.length]).join('');
}
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const prettyCode = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c;
export const isCodeShape = (c: string) => c.length === 24 && [...c].every((ch) => ALPHA.includes(ch));
export function joinLink(code: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}#/settings?sync=${code}`;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android 폰' : 'Android 태블릿';
  return 'PC';
}
export const deviceName = (d: string | null) => (d ? d.replace(/-[a-z0-9]+$/, '') : '');

// ---------- 상태 ----------
function readCfg(): Cfg | null {
  try { const c = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null'); return c?.code ? c : null; } catch { return null; }
}
let cfg: Cfg | null = readCfg();
let baseStr: string | null = localStorage.getItem(BASE_KEY);
const myDevice = cfg?.device ?? `${deviceLabel()}-${Math.random().toString(36).slice(2, 6)}`;

let snap: SyncSnap = {
  enabled: !!cfg, code: cfg?.code ?? null, status: cfg ? 'ok' : 'off',
  lastSyncAt: null, error: null, device: myDevice, remoteDevice: null,
};
const listeners = new Set<() => void>();
const set = (p: Partial<SyncSnap>) => { snap = { ...snap, ...p }; listeners.forEach((l) => l()); };
export function useSync(): SyncSnap {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snap);
}

function saveCfg() {
  if (cfg) localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); else localStorage.removeItem(CFG_KEY);
}
function saveBase(s: string | null) {
  baseStr = s;
  try { if (s == null) localStorage.removeItem(BASE_KEY); else localStorage.setItem(BASE_KEY, s); }
  catch { /* 저장 공간 부족: 다음 실행 때 한 번 더 올리게 될 뿐 */ }
}

// ---------- 스토어 연결 ----------
let getState: (() => AppState) | null = null;
let applyState: ((s: AppState) => void) | null = null;
let notify: ((msg: string) => void) | null = null;
let lastApplied: AppState | null = null;

export function attachStore(get: () => AppState, apply: (s: AppState) => void, toast: (m: string) => void) {
  getState = get; applyState = apply; notify = toast;
  start();
}

function applyRemote(s: AppState) {
  lastApplied = s;
  saveBase(JSON.stringify(s));
  applyState?.(s);
}

let pushTimer: number | undefined;
/** 스토어 상태가 바뀔 때마다 불린다 */
export function onLocalChange(s: AppState) {
  if (!cfg || s === lastApplied) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void push(), PUSH_DELAY);
}

// ---------- 서버 ----------
class SyncError extends Error {}
async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new SyncError('offline');
  }
  const text = await res.text();
  if (!res.ok) {
    let j: { code?: string; message?: string } = {};
    try { j = JSON.parse(text); } catch { /* JSON 아님 */ }
    if (j.code === 'PGRST202' || res.status === 404) throw new SyncError('동기화 서버 준비가 안 됐어요. Supabase에 동기화 SQL을 먼저 실행해 주세요.');
    throw new SyncError(j.message || `동기화 서버 오류 (${res.status})`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

interface PushRes { ok: boolean; rev: number; data?: unknown; device?: string }
interface PullRes { rev: number; data: unknown; device?: string }
interface HeadRes { rev: number; device?: string }

let busy = false;
let again = false;

function fail(e: unknown) {
  const off = (e as Error).message === 'offline' || !navigator.onLine;
  set({ status: off ? 'offline' : 'error', error: off ? null : (e as Error).message });
}
const done = (remoteDevice?: string | null) =>
  set({ status: 'ok', error: null, lastSyncAt: Date.now(), ...(remoteDevice !== undefined ? { remoteDevice } : {}) });

const localDirty = () => !!getState && JSON.stringify(getState()) !== baseStr;

/** 이 기기 변경을 올린다. 서버가 그새 바뀌었으면 병합 후 다시 올린다 */
async function push(): Promise<void> {
  if (!cfg || !getState) return;
  if (busy) { again = true; return; }
  const st = getState();
  const body = JSON.stringify(st);
  if (body === baseStr) return;
  busy = true; set({ status: 'syncing' });
  try {
    const r = await rpc<PushRes>('ws_push', { p_key: cfg.code, p_base: cfg.rev, p_data: st, p_device: cfg.device });
    if (r.ok) {
      cfg.rev = r.rev; saveCfg(); saveBase(body);
      broadcast(r.rev);
      done(cfg.device);
    } else {
      const remote = normalizeState(r.data);
      if (!remote) throw new SyncError('서버 데이터 형식이 맞지 않아요.');
      const cur = getState();
      const base = baseStr ? (JSON.parse(baseStr) as AppState) : null;
      const merged = base ? merge3(base, cur, remote) : remote;
      cfg.rev = r.rev; saveCfg();
      applyRemote(merged);
      if (!deepEqual(merged, remote)) { saveBase(JSON.stringify(remote)); again = true; }
      done(r.device ?? null);
      notify?.(`${deviceName(r.device ?? null) || '다른 기기'}에서 바꾼 내용과 합쳤어요.`);
    }
  } catch (e) { fail(e); }
  finally {
    busy = false;
    if (again || localDirty()) { again = false; if (snap.status !== 'offline' && snap.status !== 'error') void push(); }
  }
}

/** 서버에 새 버전이 있으면 받는다 */
export async function pull(): Promise<void> {
  if (!cfg || !getState || busy) return;
  try {
    const h = await rpc<HeadRes | null>('ws_head', { p_key: cfg.code });
    if (!h) { cfg.rev = 0; saveCfg(); saveBase(null); return push(); } // 서버에서 지워졌으면 다시 올림
    if (h.rev === cfg.rev) { if (localDirty()) return push(); return done(); }
    if (localDirty()) return push(); // 충돌 → push 쪽에서 병합
    busy = true; set({ status: 'syncing' });
    const r = await rpc<PullRes | null>('ws_pull', { p_key: cfg.code });
    const remote = r && normalizeState(r.data);
    if (!r || !remote) throw new SyncError('서버 데이터를 읽지 못했어요.');
    if (localDirty()) { busy = false; return push(); } // 받는 사이에 이 기기에서 고침
    cfg.rev = r.rev; saveCfg();
    applyRemote(remote);
    done(r.device ?? null);
    notify?.(`${deviceName(r.device ?? null) || '다른 기기'}의 변경을 받았어요.`);
  } catch (e) { fail(e); }
  finally { busy = false; }
}

export async function syncNow(): Promise<void> {
  set({ error: null });
  if (localDirty()) await push(); else await pull();
}

// ---------- 켜기/끄기 ----------
/** 이 기기 데이터로 새 동기화를 시작 */
export async function startNew(): Promise<string> {
  if (!getState) throw new Error('준비 중');
  const code = newCode();
  cfg = { code, rev: 0, device: myDevice };
  saveCfg(); saveBase(null);
  set({ enabled: true, code, status: 'syncing', error: null });
  await push();
  if (snap.status !== 'ok') { const err = snap.error ?? '인터넷 연결을 확인해 주세요.'; stopLocal(); throw new Error(err); }
  start();
  return code;
}

/** 서버에 그 코드의 데이터가 있는지(연결 전 확인용) */
export async function peek(code: string): Promise<{ rev: number; device?: string; updated_at?: string } | null> {
  try { return await rpc('ws_head', { p_key: code }); }
  catch (e) { throw new Error((e as Error).message === 'offline' ? '인터넷에 연결되어 있지 않아요.' : (e as Error).message); }
}

/** 다른 기기에서 만든 코드로 연결: 이 기기 데이터는 서버 데이터로 바뀐다 */
export async function join(code: string): Promise<void> {
  let r: PullRes | null;
  try { r = await rpc<PullRes | null>('ws_pull', { p_key: code }); }
  catch (e) { throw new Error((e as Error).message === 'offline' ? '인터넷에 연결되어 있지 않아요.' : (e as Error).message); }
  const remote = r && normalizeState(r.data);
  if (!r || !remote) throw new Error('이 코드로 저장된 데이터가 없어요. 코드를 다시 확인해 주세요.');
  cfg = { code, rev: r.rev, device: myDevice };
  saveCfg();
  set({ enabled: true, code, error: null });
  applyRemote(remote);
  done(r.device ?? null);
  start();
}

function stopLocal() {
  cfg = null; saveCfg(); saveBase(null);
  window.clearTimeout(pushTimer);
  closeRT();
  set({ enabled: false, code: null, status: 'off', error: null, lastSyncAt: null, remoteDevice: null });
}
/** 이 기기만 연결을 끊는다(서버 데이터와 다른 기기는 그대로) */
export function disconnect() { stopLocal(); }

// ---------- 실시간 알림(Supabase Realtime broadcast, Phoenix 프로토콜) ----------
let ws: WebSocket | null = null;
let topic = '';
let hb: number | undefined;
let refN = 0;
let retry = 0;
let retryTimer: number | undefined;

async function topicFor(code: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`winter-study:${code}`));
  return 'realtime:ws-' + Array.from(new Uint8Array(d).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}
const send = (m: object) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...m, ref: String(++refN) })); };

async function openRT() {
  if (!cfg || ws || typeof WebSocket === 'undefined' || document.visibilityState === 'hidden') return;
  topic = await topicFor(cfg.code);
  if (!cfg || ws) return;
  const sock = new WebSocket(`${SB_URL.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${SB_ANON}&vsn=1.0.0`);
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    const ref = String(++refN);
    sock.send(JSON.stringify({
      topic, event: 'phx_join', ref, join_ref: ref,
      payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false }, access_token: SB_ANON },
    }));
    hb = window.setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {} }), 25_000);
  };
  sock.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data as string);
      if (m.topic === topic && m.event === 'broadcast' && m.payload?.event === 'rev') {
        const p = m.payload.payload as { rev: number; device: string };
        if (cfg && p.device !== cfg.device && p.rev > cfg.rev) void pull();
      }
    } catch { /* 모르는 메시지는 무시 */ }
  };
  sock.onclose = () => {
    window.clearInterval(hb);
    if (ws === sock) ws = null;
    if (cfg && document.visibilityState === 'visible') {
      retryTimer = window.setTimeout(() => void openRT(), Math.min(30_000, 1000 * 2 ** retry++));
    }
  };
}
function closeRT() {
  window.clearTimeout(retryTimer);
  window.clearInterval(hb);
  const s = ws; ws = null;
  s?.close();
}
function broadcast(rev: number) {
  if (!cfg) return;
  send({ topic, event: 'broadcast', payload: { type: 'broadcast', event: 'rev', payload: { rev, device: cfg.device } } });
}

// ---------- 생명주기 ----------
let started = false;
function start() {
  if (!cfg || !getState) return;
  void openRT();
  void syncNow();
  if (started) return;
  started = true;
  window.setInterval(() => { if (cfg && document.visibilityState === 'visible') void syncNow(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!cfg) return;
    if (document.visibilityState === 'visible') { void openRT(); void syncNow(); }
    else { window.clearTimeout(pushTimer); void push(); closeRT(); }
  });
  window.addEventListener('online', () => { if (cfg) { void openRT(); void syncNow(); } });
}
