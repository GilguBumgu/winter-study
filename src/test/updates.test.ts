import { describe, expect, it } from 'vitest';
import { whenText } from '../lib/univinfo';
import { parseLog } from '../../scripts/univ-updates.mjs';

describe('대학 자료 업데이트 기록', () => {
  it('git 기록에서 시각·제목·바뀐 대학', () => {
    const x = parseLog('\x012026-12-31T07:00:00+00:00\x02대학 상세 조사 2곳 추가\n\npublic/univinfo/index.json\npublic/univinfo/경북대.json\npublic/univinfo/부산대.json\n\x012026-12-29T15:57:44+00:00\x02Audit plan\n\nsrc/data/plan28.ts\n');
    expect(x).toEqual([{ at: '2026-12-31T07:00:00+00:00', t: '대학 상세 조사 2곳 추가', u: ['경북대', '부산대'] }, { at: '2026-12-29T15:57:44+00:00', t: '대학 자료 수정', u: [] }]);
    expect(parseLog('')).toEqual([]);
  });
  it('시각 표시: 오늘·어제·날짜·다른 해', () => {
    const now = new Date(2027, 0, 1, 9, 0);
    expect(whenText(new Date(2027, 0, 1, 0, 5).toISOString(), now)).toBe('오늘 오전 12:05');
    expect(whenText(new Date(2026, 11, 31, 18, 20).toISOString(), now)).toBe('어제 오후 6:20');
    expect(whenText(new Date(2026, 11, 29, 12, 0).toISOString(), now)).toBe('2026년 12월 29일 오후 12:00');
  });
});
