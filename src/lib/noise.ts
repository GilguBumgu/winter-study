// 백색소음: 오디오 파일 없이 Web Audio로 직접 만든다(저작권 걱정 없음)
export type NoiseKind = 'white' | 'rain' | 'brown';
export const NOISE_LABEL: Record<NoiseKind, string> = { white: '화이트노이즈', rain: '빗소리', brown: '낮은 웅웅 소리' };

let ctx: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let cur: NoiseKind | null = null;
let vol = 0.4;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const noiseState = () => ({ kind: cur, volume: vol });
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
  if (notify) emit();
}

export function setNoiseVolume(v: number) {
  vol = Math.max(0, Math.min(1, v));
  if (gain) gain.gain.value = vol;
  emit();
}
