import { useNow, useStore } from '../store';
import { toISO, weekday } from '../lib/date';
import { fmtLeft, hallNow, type HallNow } from '../lib/hall';
import { isListDay } from '../lib/schedule';

/** 지금의 독서실 상태. 일요일·휴일(자율 출결)과 이용 기간 밖이면 null */
export function useHallNow(): HallNow | null {
  const { state: { settings: s } } = useStore();
  const d = new Date(useNow(true, 1000)), day = toISO(d);
  if (!s.hallFrom || day < s.hallFrom || (s.hallTo && day > s.hallTo) || weekday(day) === 0 || isListDay(day)) return null;
  return hallNow(d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
}

export function HallBar({ now }: { now: HallNow }) {
  return (
    <section className={`hallbar${now.focus ? ' focus' : ''}`} aria-label="독서실 시간">
      <p role="status">{now.period && <span className="hallbar-p">{now.period}</span>}지금은 {now.name}입니다{now.focus && '(학습관 출입통제)'}</p>
      <p>{now.next}까지 남은 시간 <b className="num" role="timer">{fmtLeft(now.left)}</b></p>
    </section>
  );
}
