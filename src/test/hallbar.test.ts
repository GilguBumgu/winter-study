import { expect, it } from 'vitest';
import { fmtLeft, hallNow } from '../lib/hall';
const at = (h: number, m: number, s = 0) => { const r = hallNow(h * 3600 + m * 60 + s); return r && [r.focus, r.name, r.next, fmtLeft(r.left)]; };
it('독서실 시간표대로 집중·쉬는·식사시간과 남은 시간', () => {
  expect(at(6, 59, 59)).toBeNull();
  expect(at(7, 0)).toEqual([false, '입실시간', '집중시간', '1:00:00']);
  expect(at(8, 0)).toEqual([true, '집중시간', '쉬는시간', '1:40:00']);
  expect(at(9, 39, 59)).toEqual([true, '집중시간', '쉬는시간', '00:01']);
  expect(at(9, 40)).toEqual([false, '쉬는시간', '집중시간', '20:00']);
  expect(at(11, 30)).toEqual([true, '집중시간', '점심시간', '30:00']);
  expect(at(12, 0)).toEqual([false, '점심시간', '집중시간', '1:20:00']);
  expect(at(16, 50)).toEqual([true, '집중시간', '저녁시간', '10:00']);
  expect(at(18, 19, 30)).toEqual([false, '저녁시간', '집중시간', '00:30']);
  expect(at(21, 0)).toEqual([true, '집중시간', '자율학습', '1:00:00']);
  expect(at(22, 0)).toEqual([false, '자율학습', '퇴실', '1:00:00']);
  expect(at(23, 0)).toBeNull();
});
