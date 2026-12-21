// 이 기기 식별자(타이머를 켠 기기 구분·동기화 표시용). 백업에는 안 들어감
const KEY = 'winter-study:device';

function label(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android 폰' : 'Android 태블릿';
  return 'PC';
}

let cached: string | null = null;
export function deviceId(): string {
  if (cached) return cached;
  try {
    cached = localStorage.getItem(KEY);
    if (!cached) { cached = `${label()}-${Math.random().toString(36).slice(2, 6)}`; localStorage.setItem(KEY, cached); }
  } catch { cached = `${label()}-tmp`; }
  return cached;
}
export const deviceName = (d: string | null | undefined) => (d ? d.replace(/-[a-z0-9]+$/, '') : '');
