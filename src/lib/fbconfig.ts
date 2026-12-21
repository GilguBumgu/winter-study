// Firebase 프로젝트 설정. 웹 앱 설정값(apiKey 등)은 공개돼도 되는 값이고, 실제 보호는 Firestore 보안 규칙이 한다.
// 1) 여기에 직접 넣거나  2) 앱의 설정 → 기기 간 동기화에서 붙여 넣으면(이 기기에 저장) 된다.
export interface FbConfig { apiKey: string; authDomain?: string; projectId: string; appId?: string; storageBucket?: string; messagingSenderId?: string }

export const BUILTIN_FIREBASE: FbConfig | null = null;

const KEY = 'winter-study:firebase-config';

export function getFbConfig(): FbConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const c = JSON.parse(raw); if (c?.apiKey && c?.projectId) return c; }
  } catch { /* 무시 */ }
  return BUILTIN_FIREBASE;
}
export function setFbConfig(c: FbConfig | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY);
}

/** 콘솔에서 복사한 `const firebaseConfig = { apiKey: "...", ... };` 를 그대로 읽는다 */
export function parseFbConfig(text: string): FbConfig | null {
  const t = text.trim();
  try { const j = JSON.parse(t); if (j.apiKey && j.projectId) return pick(j); } catch { /* JS 객체 모양 */ }
  const get = (k: string) => t.match(new RegExp(`${k}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`))?.[1];
  const c = { apiKey: get('apiKey'), authDomain: get('authDomain'), projectId: get('projectId'), appId: get('appId'), storageBucket: get('storageBucket'), messagingSenderId: get('messagingSenderId') };
  return c.apiKey && c.projectId ? pick(c) : null;
}
function pick(c: Record<string, unknown>): FbConfig {
  const out: Record<string, string> = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId']) if (typeof c[k] === 'string') out[k] = c[k] as string;
  return out as unknown as FbConfig;
}

const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export const packFb = (c: FbConfig) => b64u(JSON.stringify({ a: c.apiKey, p: c.projectId, d: c.authDomain, i: c.appId }));
export function unpackFb(s: string): FbConfig | null {
  try { const o = JSON.parse(unb64u(s)); return o.a && o.p ? { apiKey: o.a, projectId: o.p, authDomain: o.d, appId: o.i } : null; } catch { return null; }
}
