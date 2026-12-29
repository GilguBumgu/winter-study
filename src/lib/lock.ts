// 기기 관리 칸 비밀번호. 비밀번호 자체는 저장하지 않고 되돌릴 수 없는 값(PBKDF2)만 동기화 데이터에 둔다
export interface Lock { salt: string; hash: string }

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

async function derive(pw: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 300_000 }, key, 256));
}

export async function makeLock(pw: string): Promise<Lock> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(pw, salt) };
}
export const checkLock = async (pw: string, l: Lock) => (await derive(pw, l.salt)) === l.hash;

// 연속으로 틀리면 잠깐 막는다(새로고침해도 유지)
const KEY = 'winter-study:lock-tries';
const MAX = 5, WAIT = 60_000;
interface Tries { n: number; until: number }
const read = (): Tries => { try { return { n: 0, until: 0, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { n: 0, until: 0 }; } };
export const lockedFor = (now = Date.now()) => Math.max(0, read().until - now);
export function noteTry(ok: boolean, now = Date.now()) {
  if (ok) { localStorage.removeItem(KEY); return; }
  const n = read().n + 1;
  localStorage.setItem(KEY, JSON.stringify(n >= MAX ? { n: 0, until: now + WAIT } : { n, until: 0 }));
}
