// 월간 달력(계획표 월간 보기·커리큘럼 마감일 보기 공용)
import { addDays, fromISO, toISO, WEEKDAY_KO, type ISODate } from '../lib/date';

export interface DayItem { text: string; tone?: 'event' | 'plan' | 'done' | 'late' | 'exam' }
export interface DayMark {
  /** 형광펜 표시(마감일 등) */
  hl?: boolean;
  /** 테두리 표시(예상 완강일 등) */
  ring?: boolean;
  note?: string;
  items?: DayItem[];
}

export const monthOf = (d: ISODate) => d.slice(0, 7);
export function shiftMonth(m: string, n: number): string {
  const d = fromISO(`${m}-01`);
  d.setMonth(d.getMonth() + n);
  return toISO(d).slice(0, 7);
}
export const fmtMonth = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5, 7))}월`;

export function MonthCal({ month, marks, today, onDay, maxItems = 3, label }: {
  month: string; marks: Record<ISODate, DayMark>; today: ISODate; onDay?: (d: ISODate) => void; maxItems?: number; label?: string;
}) {
  const first = `${month}-01` as ISODate;
  const start = addDays(first, -fromISO(first).getDay());
  const cells: ISODate[] = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(start, i));
  const rows = cells[35].slice(0, 7) === month ? 6 : 5;
  return (
    <div className="mcal" role="grid" aria-label={label ?? fmtMonth(month)}>
      <div className="mcal-head" role="row">
        {WEEKDAY_KO.map((w, i) => <span key={w} role="columnheader" className={i === 0 ? 'sun' : undefined}>{w}</span>)}
      </div>
      <div className="mcal-body">
        {cells.slice(0, rows * 7).map((d) => {
          const m = marks[d];
          const out = d.slice(0, 7) !== month;
          const items = m?.items ?? [];
          const cls = ['mcal-day', out && 'out', d === today && 'today', m?.hl && 'hl', m?.ring && 'ring'].filter(Boolean).join(' ');
          const body = (
            <>
              <span className="mcal-n num">{Number(d.slice(8))}</span>
              {m?.note && <span className="mcal-note">{m.note}</span>}
              {items.slice(0, maxItems).map((it, i) => <span key={i} className={`mcal-item ${it.tone ?? 'plan'}`}>{it.text}</span>)}
              {items.length > maxItems && <span className="mcal-more">+{items.length - maxItems}</span>}
            </>
          );
          const aria = `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일${m?.hl ? ' 마감' : ''}${m?.note ? ` ${m.note}` : ''}${items.length ? ` ${items.map((x) => x.text).join(', ')}` : ''}`;
          return onDay
            ? <button key={d} role="gridcell" className={cls} onClick={() => onDay(d)} aria-label={aria}>{body}</button>
            : <div key={d} role="gridcell" className={cls} aria-label={aria}>{body}</div>;
        })}
      </div>
    </div>
  );
}
