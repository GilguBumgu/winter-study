// 대학 상세 조사(public/univinfo/*.json). 매일 아침 예약 작업이 대학별 파일을 하나씩 채우고 고친다
/** y = 어느 학년도 자료인지(2028 우선, 없으면 2027). 학교 소개처럼 학년도와 상관없으면 생략. s = src 번호 */
export interface InfoItem { k: string; v: string; y?: number; s: number }
export interface InfoSection { t: string; items: InfoItem[] }
export interface InfoTable { t: string; y: number; s: number; cols: string[]; rows: (string | number | null)[][]; note?: string }
export interface UnivInfo { u: string; checked: string; sections: InfoSection[]; tables?: InfoTable[]; src: { label: string; url: string; date?: string }[]; /** 아직 못 찾은 것 */ todo?: string[] }
/** 대학 → [확인일, 항목 수, 2028 항목 수] */
export type InfoIndex = Record<string, [string, number, number]>;
/** 칸 순서. 여기 없는 이름은 쓰지 않는다 */
export const SECTIONS = ['2028 변경점', '수시', '정시', '논술·면접·실기', '학생부 반영', '학과·정원', '권장 과목', '학교폭력 반영', '장학금', '기숙사·생활', '캠퍼스·교통', '취업·진학', '특징'] as const;

const url = (f: string) => `${import.meta.env.BASE_URL}univinfo/${encodeURIComponent(f)}.json`;
async function get<T>(f: string): Promise<T | null> {
  const r = await fetch(url(f), { cache: 'no-cache' });
  // 없는 파일에 index.html을 돌려주는 서버도 있음
  if (r.status === 404 || (r.ok && !(r.headers.get('content-type') ?? '').includes('json'))) return null;
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}
export const loadInfo = (u: string) => get<UnivInfo>(u);
let idx: Promise<InfoIndex> | null = null;
export function loadInfoIndex(): Promise<InfoIndex> {
  idx ??= get<InfoIndex>('index').then((x) => x ?? {}).catch((e) => { idx = null; throw e; });
  return idx;
}

/** 대학 자료 업데이트 기록(빌드할 때 scripts/univ-updates.mjs가 만듦). 최근 것부터 */
export interface UnivUpdate { at: string; t: string; u: string[] }
export async function loadUpdates(): Promise<UnivUpdate[]> {
  const r = await fetch(`${import.meta.env.BASE_URL}univ-updates.json`, { cache: 'no-cache' });
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(String(r.status));
  return r.json() as Promise<UnivUpdate[]>;
}
/** 오늘 오전 8:12 / 어제 오후 6:20 / 12월 29일 오전 1:41 */
export function whenText(at: string, now = new Date()): string {
  const d = new Date(at), h = d.getHours(), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 86400000);
  const date = ago === 0 ? '오늘' : ago === 1 ? '어제' : `${d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${date} ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}
