// 백색소음: 오디오 파일 없이 Web Audio로 직접 만든다(저작권 걱정 없음)
export type NoiseKind = 'white' | 'rain' | 'brown';
export const NOISE_LABEL: Record<NoiseKind, string> = { white: '화이트노이즈', rain: '빗소리', brown: '낮은 웅웅 소리' };

let ctx: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let cur: NoiseKind | null = null;
let yt: string | null = null; // 재생 중인 유튜브 영상 id
let file: string | null = null; // 재생 중인 내 소리 파일 id
let audio: HTMLAudioElement | null = null;
let vol = 0.4;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const noiseState = () => ({ kind: cur, yt, file, volume: vol });
export function onNoise(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

function buffer(c: AudioContext, kind: NoiseKind): AudioBuffer {
  const len = c.sampleRate * 4;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w * 0.5;
    else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12; }
  }
  // 이어 붙이는 자리에서 '틱' 소리가 나지 않게 끝을 부드럽게
  const f = Math.floor(c.sampleRate * 0.05);
  for (let i = 0; i < f; i++) { d[i] *= i / f; d[len - 1 - i] *= i / f; }
  return b;
}

export function playNoise(kind: NoiseKind) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    stopNoise(false);
    yt = null;
    gain = ctx.createGain();
    gain.gain.value = vol;
    src = ctx.createBufferSource();
    src.buffer = buffer(ctx, kind);
    src.loop = true;
    if (kind === 'rain') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      src.connect(lp).connect(gain);
    } else src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    cur = kind;
  } catch (e) {
    console.warn('소리를 재생하지 못했어요', e);
    cur = null;
  }
  emit();
}

export function stopNoise(notify = true) {
  try { src?.stop(); } catch { /* 이미 멈춤 */ }
  src?.disconnect(); gain?.disconnect();
  src = null; gain = null; cur = null;
  stopFile();
  if (notify) { yt = null; emit(); }
}

export function setNoiseVolume(v: number) {
  vol = Math.max(0, Math.min(1, v));
  if (gain) gain.gain.value = vol;
  if (audio) audio.volume = vol;
  emit();
}

// ── 유튜브 소리: 공식 임베드 플레이어로 재생(파일을 내려받지 않음) ──
export type YtSound = { id: string; title: string };
const YT_KEY = 'winter-study:yt-sounds';
const YT_DEFAULT: YtSound[] = [{ id: 'Klh683_rUmw', title: '유튜브 공부 소리' }];
export function ytSounds(): YtSound[] {
  try { const v = JSON.parse(localStorage.getItem(YT_KEY) ?? 'null'); if (Array.isArray(v)) return v; } catch { /* 기본값 */ }
  return YT_DEFAULT;
}
export function saveYtSounds(list: YtSound[]) { localStorage.setItem(YT_KEY, JSON.stringify(list)); emit(); }

/** youtu.be/ID, youtube.com/watch?v=ID, /shorts/ID, /live/ID, /embed/ID 또는 ID 그대로 */
export function parseYtId(input: string): string | null {
  const t = input.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1, 12)) ? u.pathname.slice(1, 12) : null;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/);
      return m ? m[1] : null;
    }
  } catch { /* 주소 아님 */ }
  return null;
}

export function playYt(id: string) {
  stopNoise(false);
  yt = id;
  emit();
}

/** 제목은 브라우저에서 oEmbed로 한 번 가져와 저장(실패하면 기본 이름 유지) */
export async function fetchYtTitle(id: string): Promise<string | null> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
    if (!r.ok) return null;
    const j = (await r.json()) as { title?: string };
    return j.title?.trim() || null;
  } catch { return null; }
}


// ── 내 소리 파일: 이 기기의 IndexedDB에만 저장(서버·동기화로 올라가지 않음) ──
export type FileSound = { id: string; name: string; size: number; type: string; blob?: Blob };
const DB = 'winter-study-sounds';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((res, rej) => {
    const q = fn(d.transaction('files', mode).objectStore('files'));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  }));
}
export const MAX_SOUND_MB = 300;
export async function addSoundFile(f: File): Promise<FileSound> {
  if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|m4a|mp4|aac|wav|ogg|webm)$/i.test(f.name)) throw new Error('소리 파일(mp3·m4a·mp4 등)만 넣을 수 있어요.');
  if (f.size > MAX_SOUND_MB * 1024 * 1024) throw new Error(`${MAX_SOUND_MB}MB보다 큰 파일은 못 넣어요.`);
  const item: FileSound = { id: `f${Date.now()}`, name: f.name.replace(/\.[^.]+$/, ''), size: f.size, type: f.type, blob: f };
  await tx('readwrite', (s) => s.put(item));
  emit();
  return item;
}
export async function listSoundFiles(): Promise<FileSound[]> {
  try {
    const all = await tx<FileSound[]>('readonly', (s) => s.getAll() as IDBRequest<FileSound[]>);
    return all.map(({ blob: _b, ...x }) => x).sort((a, b) => (a.id < b.id ? -1 : 1));
  } catch { return []; }
}
export async function removeSoundFile(id: string) {
  if (file === id) stopNoise();
  await tx('readwrite', (s) => s.delete(id));
  emit();
}
let fileUrl: string | null = null;
function stopFile() {
  if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  audio = null; fileUrl = null; file = null;
}
export async function playFile(id: string) {
  const item = await tx<FileSound | undefined>('readonly', (s) => s.get(id) as IDBRequest<FileSound | undefined>);
  if (!item?.blob) return;
  stopNoise(false);
  yt = null;
  fileUrl = URL.createObjectURL(item.blob);
  audio = new Audio(fileUrl);
  audio.loop = true;
  audio.volume = vol;
  audio.setAttribute('playsinline', '');
  file = id;
  emit();
  try { await audio.play(); } catch (e) { console.warn('파일을 재생하지 못했어요', e); stopNoise(); }
}
