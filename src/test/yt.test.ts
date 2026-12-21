import { describe, expect, it } from 'vitest';
import { parseYtId } from '../lib/noise';

describe('유튜브 링크 읽기', () => {
  it.each([
    ['https://youtu.be/Klh683_rUmw?si=hwerKfGfnYZ721pY', 'Klh683_rUmw'],
    ['https://www.youtube.com/watch?v=Klh683_rUmw&t=30', 'Klh683_rUmw'],
    ['https://m.youtube.com/watch?v=Klh683_rUmw', 'Klh683_rUmw'],
    ['https://youtube.com/shorts/Klh683_rUmw', 'Klh683_rUmw'],
    ['https://www.youtube.com/live/Klh683_rUmw?feature=share', 'Klh683_rUmw'],
    ['Klh683_rUmw', 'Klh683_rUmw'],
  ])('%s', (url, id) => expect(parseYtId(url)).toBe(id));
  it('유튜브가 아니면 null', () => {
    expect(parseYtId('https://example.com/watch?v=Klh683_rUmw')).toBeNull();
    expect(parseYtId('아무 글')).toBeNull();
  });
});
