import { useNow, useStore } from '../store';
import { toISO, weekday } from '../lib/date';
import { fmtLeft, hallNow, type HallNow } from '../lib/hall';
import { isListDay } from '../lib/schedule';

/** 지금의 독서실 상태. 일요일·휴일(자율 출결)과 이용 기간 밖이면 null */
function useHallNow(): HallNow | null {
  const { state: { settings: s } } = useStore();
  const d = new Date(useNow(true, 1000)), day = toISO(d);
  if (!s.hallFrom || day < s.hallFrom || (s.hallTo && day > s.hallTo) || weekday(day) === 0 || isListDay(day)) return null;
  return hallNow(d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
}

/** 오늘 화면 시계 왼쪽의 타원 안내. 폰에서는 짧게 */
export function HallPill() {
  const now = useHallNow();
  if (!now) return null;
  return (
    <section className={`hallpill${now.focus ? ' focus' : ''}`} aria-label="독서실 시간">
      <span><span className="wide">{now.period && `${now.period} · `}지금은 </span>{now.name}<span className="wide">입니다{now.focus && '(학습관 출입통제)'}</span></span>
      <span>{now.next}까지 <span className="wide">남은 시간 </span><b className="num" role="timer">{fmtLeft(now.left)}</b></span>
    </section>
  );
}
