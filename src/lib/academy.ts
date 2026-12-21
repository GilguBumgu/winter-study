// 영어 숙제 앱(unified-sys) 연결 — 학생 계정으로 '읽기만' 한다.
// - 로그인하면 서버가 주는 토큰만 이 기기에 저장(비밀번호는 저장하지 않음)
// - 토큰과 받아 온 내용은 백업 JSON에 넣지 않는다(다른 기기로 옮겨지지 않게)
import { useSyncExternalStore } from 'react';
import { isLessonWord } from './wordmaster';

// unified-sys의 config.js에 있는 공개(anon) 키. 권한은 서버 RLS가 막으므로 공개돼도 안전한 값.
export const SB_URL = 'https://jbxhatmzflnhqmikcjco.supabase.co';
export const SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpieGhhdG16ZmxuaHFtaWtjamNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxNjU5NjUsImV4cCI6MjA5OTc0MTk2NX0.h8HWtW86VEFoSr9rdxF88k72mLwBH0KmSabu3C64vq4';
export const HW_APP_URL = 'https://unified-sys.vercel.app/m.html';

const TOKEN_KEY = 'winter-study:academy-token';
const CACHE_KEY = 'winter-study:academy-cache';
const FRESH_MS = 10 * 60 * 1000;

export type AsgStatus = 'done' | 'fail' | 'none' | 'na' | string;

export interface Assignment {
  cls?: string;
  date: string;
  name: string;
  status: AsgStatus;
  wb?: string;
  sheet?: string;
}
export interface WordTask { text?: string; passed?: boolean; retry?: number; off?: boolean }
export interface Reg { cls?: string; days?: string; time?: string; kind?: string; start?: string | null; end?: string | null; words?: WordTask[] }
export interface Portal { name?: string; org?: string; assignments?: Assignment[]; regs?: Reg[] }

interface Snapshot {
  connected: boolean;
  data: Portal | null;
  fetchedAt: number | null;
  loading: boolean;
  error: string | null;
}

function readCache(): { data: Portal | null; at: number | null } {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { data: null, at: null };
    const o = JSON.parse(raw);
    return { data: o.data ?? null, at: o.at ?? null };
  } catch { return { data: null, at: null }; }
}

const cache0 = readCache();
let snap: Snapshot = {
  connected: !!localStorage.getItem(TOKEN_KEY),
  data: cache0.data,
  fetchedAt: cache0.at,
  loading: false,
  error: null,
};
const listeners = new Set<() => void>();
const set = (p: Partial<Snapshot>) => { snap = { ...snap, ...p }; listeners.forEach((l) => l()); };

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('숙제 앱 서버에 접속하지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = '';
    try { msg = JSON.parse(text).message ?? ''; } catch { /* 본문이 JSON이 아님 */ }
    throw new Error(msg || `숙제 앱 서버 오류 (${res.status})`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export async function academyLogin(username: string, pw: string): Promise<void> {
  set({ loading: true, error: null });
  try {
    const token = await rpc<string>('student_login', { p_username: username.trim(), p_pw: pw });
    if (!token) throw new Error('로그인 응답이 비어 있어요.');
    localStorage.setItem(TOKEN_KEY, token);
    set({ connected: true });
    await academyRefresh(true);
  } catch (e) {
    const m = (e as Error).message;
    set({ loading: false, error: m.includes('올바르지') ? '아이디 또는 비밀번호가 올바르지 않습니다.' : m });
    throw e;
  }
}

export async function academyRefresh(force = false): Promise<void> {
  const tok = localStorage.getItem(TOKEN_KEY);
  if (!tok) return;
  if (!force && snap.fetchedAt && Date.now() - snap.fetchedAt < FRESH_MS) return;
  set({ loading: true, error: null });
  try {
    const data = await rpc<Portal>('student_portal', { p_token: tok });
    const at = Date.now();
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data, at })); } catch { /* 저장 공간 부족 */ }
    set({ data, fetchedAt: at, loading: false });
  } catch (e) {
    // 받아 둔 내용은 그대로 두고 오류만 알린다(오프라인 대비)
    set({ loading: false, error: (e as Error).message });
  }
}

export async function academyLogout(): Promise<void> {
  const tok = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(CACHE_KEY);
  set({ connected: false, data: null, fetchedAt: null, error: null, loading: false });
  if (tok) { try { await rpc('student_logout', { p_token: tok }); } catch { /* 이미 끊긴 토큰이어도 괜찮음 */ } }
}

export function useAcademy(): Snapshot {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snap);
}

// ───── 화면용 계산 ─────
export const STATUS_LABEL: Record<string, string> = { done: '완료', fail: '미달', none: '할 일', na: '해당없음' };

/** 숙제 앱과 같은 기준: 미달이거나 아직 안 한 과제 */
export const isLive = (a: Assignment) => a.status === 'fail' || a.status === 'none';

/** 오늘 볼 과제: 밀린 것(14일 안) + 오늘~3일 뒤 할 일 + 오늘 끝낸 것 */
export function homeworkFor(data: Portal | null, today: string, ago14: string, in3: string, words = false): Assignment[] {
  const list = (data?.assignments ?? []).filter((a) => isLessonWord(a) === words).filter((a) =>
    (isLive(a) && a.date >= ago14 && a.date <= in3) || (a.status === 'done' && a.date === today));
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 아직 통과 못 한 단어 진도(선생님이 멈춘 칸·끝난 특강 제외) */
export function pendingWords(data: Portal | null, today: string): { cls?: string; text: string; retry?: number }[] {
  const out: { cls?: string; text: string; retry?: number }[] = [];
  for (const r of data?.regs ?? []) {
    if (r.end && r.end < today) continue;
    for (const w of r.words ?? []) if (w.text && !w.passed && !w.off) out.push({ cls: r.cls, text: w.text, retry: w.retry });
  }
  return out;
}
