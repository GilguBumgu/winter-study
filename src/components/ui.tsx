import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Course } from '../types';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export type IconName =
  | 'today' | 'curriculum' | 'achieve' | 'grades' | 'star' | 'plan' | 'time' | 'book' | 'settings'
  | 'check' | 'play' | 'pause' | 'stop' | 'alert' | 'chev-l' | 'chev-r' | 'chev-d' | 'chev-u' | 'camera' | 'plus' | 'grip' | 'close'
  | 'desk' | 'sound' | 'edit' | 'trash' | 'sun' | 'moon' | 'inbox' | 'mark';

export function Icon({ name, title }: { name: IconName; title?: string }) {
  const paths: Record<IconName, ReactNode> = {
    today: <><rect x="3.5" y="5" width="17" height="15" rx="3" {...P} /><path d="M3.5 9.5h17M8 3v4M16 3v4" {...P} /><circle cx="12" cy="14.5" r="1.6" fill="currentColor" /></>,
    curriculum: <><path d="M8 6h12M8 12h12M8 18h12" {...P} /><circle cx="4" cy="6" r="1.1" fill="currentColor" /><circle cx="4" cy="12" r="1.1" fill="currentColor" /><circle cx="4" cy="18" r="1.1" fill="currentColor" /></>,
    achieve: <><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" {...P} /></>,
    grades: <><path d="M12 4.5L2.5 9l9.5 4.5L21.5 9z" {...P} /><path d="M6.5 11.2v4.6c1.4 1.5 3.3 2.2 5.5 2.2s4.1-.7 5.5-2.2v-4.6M21.5 9v5.5" {...P} /></>,
    star: <path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z" {...P} />,
    plan: <><rect x="3.5" y="3.5" width="17" height="17" rx="3" {...P} /><path d="M3.5 9h17M9 9v11.5" {...P} /></>,
    time: <><circle cx="12" cy="13" r="8" {...P} /><path d="M12 9v4l2.5 2M9.5 2.5h5" {...P} /></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" {...P} transform="translate(0 -1.5)" /></>,
    settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" {...P} /><circle cx="16" cy="7" r="2" {...P} /><circle cx="10" cy="17" r="2" {...P} /></>,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" {...P} strokeWidth={2.4} />,
    play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
    pause: <><rect x="6.5" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" /><rect x="13.7" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" /></>,
    stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />,
    alert: <><circle cx="12" cy="12" r="9" {...P} /><path d="M12 7.5v5.5" {...P} strokeWidth={2} /><circle cx="12" cy="16.3" r="1.1" fill="currentColor" /></>,
    'chev-l': <path d="M14.5 5.5L8 12l6.5 6.5" {...P} strokeWidth={2} />,
    'chev-r': <path d="M9.5 5.5L16 12l-6.5 6.5" {...P} strokeWidth={2} />,
    'chev-d': <path d="M5.5 9.5L12 16l6.5-6.5" {...P} strokeWidth={2} />,
    camera: <g {...P}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.3-2h6l1.3 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><circle cx="12" cy="12.5" r="3.5" /></g>,
    'chev-u': <path d="M5.5 14.5L12 8l6.5 6.5" {...P} strokeWidth={2} />,
    plus: <path d="M12 5v14M5 12h14" {...P} strokeWidth={2} />,
    grip: <><circle cx="9" cy="7" r="1.3" fill="currentColor" /><circle cx="15" cy="7" r="1.3" fill="currentColor" /><circle cx="9" cy="12" r="1.3" fill="currentColor" /><circle cx="15" cy="12" r="1.3" fill="currentColor" /><circle cx="9" cy="17" r="1.3" fill="currentColor" /><circle cx="15" cy="17" r="1.3" fill="currentColor" /></>,
    close: <path d="M6 6l12 12M18 6L6 18" {...P} strokeWidth={2} />,
    desk: <><rect x="3" y="4" width="18" height="12.5" rx="2.2" {...P} /><path d="M9 20.5h6M12 16.5v4" {...P} /></>,
    sound: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" {...P} /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" {...P} /></>,
    edit: <><path d="M4 20h4L19 9l-4-4L4 16z" {...P} /><path d="M13.5 6.5l4 4" {...P} /></>,
    trash: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" {...P} /></>,
    sun: <><circle cx="12" cy="12" r="4" {...P} /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" {...P} /></>,
    moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" {...P} />,
    mark: <><path d="M19 11.5V6a2.5 2.5 0 0 0-2.5-2.5h-9A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5H11M8.5 8h7M8.5 12h3.5" {...P} /><path d="M13.5 17.5l2.5 2.5 4.5-5.5" {...P} strokeWidth={2} /></>,
    inbox: <><path d="M3.5 13.5l2.5-8h12l2.5 8v5h-17z" {...P} /><path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5" {...P} /></>,
  };
  return (
    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {paths[name]}
    </svg>
  );
}

export function Check({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" className="check" aria-pressed={on} aria-label={label} onClick={onToggle}>
      <span><Icon name="check" /></span>
    </button>
  );
}

export function Bar({ value, thick, label }: { value: number; thick?: boolean; label?: string }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <div className={`bar${thick ? ' thick' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <i style={{ width: `${v * 100}%` }} />
    </div>
  );
}

/* 창이 떠 있는 동안 뒤 화면 고정. iPadOS는 overflow: hidden만으로는 뒤 화면이 계속 움직이고 창까지 끌려 올라가서,
   본문을 지금 위치에 못 박고 닫을 때 되돌린다. 창 위에 창이 떠도 한 번만 잠근다. */
let locks = 0, unlock = () => {};
function lockPage() {
  if (locks++ === 0) {
    const y = window.scrollY, hash = window.location.hash, b = document.body.style;
    Object.assign(b, { position: 'fixed', top: `${-y}px`, left: '0', right: '0' });
    document.body.classList.add('locked');
    unlock = () => {
      document.body.classList.remove('locked');
      for (const k of ['position', 'top', 'left', 'right']) b.removeProperty(k);
      window.scrollTo(0, window.location.hash === hash ? y : 0);
    };
  }
  return () => { if (--locks === 0) unlock(); };
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  useLayoutEffect(lockPage, []);
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 16 }}>
          <h2>{title}</h2>
          <span className="spacer" />
          <button className="icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

const SHORT: Record<string, string> = {
  'kickoff-algebra': '킥오프 대수',
  'kickoff-calc1': '킥오프 미적Ⅰ',
  'kickoff-stat': '킥오프 확통',
  'idea-algebra': 'IDEA 대수',
  'idea-calc1': 'IDEA 미적Ⅰ',
  'idea-stat': 'IDEA 확통',
  'kickoff-wb-algebra': '워크북 대수',
  'kickoff-wb-calc1': '워크북 미적Ⅰ',
  'kickoff-wb-stat': '워크북 확통',
  'math-mock': '전체범위 실모',
  'jnb-master': 'J&B 개념완성',
  crossout: 'CROSS OUT',
  'ajg-real-concept': '진짜 개념이다',
  'ksr-origin': 'Origin',
  'ksr-frame-dokjak': 'Frame 독서와 작문',
  'ksr-frame-lit': 'Frame 문학',
  'ydj-chongron': '유대종 총론',
};

export function shortName(c: Course | undefined): string {
  if (!c) return '';
  return SHORT[c.id] ?? c.name;
}

/** [7,8,9] → '7–9강', [3,5] → '3·5강' */
/** 강좌 단위로 '3–4강분' · '2회' 등 */
export const fmtUnits = (c: Course | undefined, ns: number[]) =>
  c?.labels ? [...ns].sort((a, b) => a - b).map((n) => c.labels![n - 1] ?? `${n}${c.unit ?? ''}`).join(' · ') : fmtLectures(ns, c?.unit ?? '강');
/** 칸 하나 이름: 이름표가 있으면 그것, 없으면 '3강' */
export const unitName = (c: Course | undefined, n: number) => c?.labels?.[n - 1] ?? `${n}${c?.unit ?? '강'}`;

export function fmtLectures(ns: number[], unit = '강'): string {
  if (!ns.length) return '';
  const s = [...ns].sort((a, b) => a - b);
  const contiguous = s.every((n, i) => i === 0 || n === s[i - 1] + 1);
  if (s.length === 1) return `${s[0]}${unit}`;
  if (contiguous) return `${s[0]}–${s[s.length - 1]}${unit}`;
  return `${s.join('·')}${unit}`;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0';
}

export function pct(v: number | null | undefined): string {
  return v == null ? '–' : `${Math.round(v * 100)}%`;
}
