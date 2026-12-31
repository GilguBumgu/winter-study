// 대학 자료가 언제 바뀌었는지 git 기록에서 뽑는다. 빌드할 때 vite.config.ts가 불러 씀(따로 적을 필요 없음)
import { execFileSync } from 'node:child_process';
const PATHS = ['public/univinfo', 'public/ipsi', ...['plan28', 'hum28', 'univs', 'recruit28', 'admission28', 'jungsi', 'ipsi27'].map((f) => `src/data/${f}.ts`)];

/** git log 글 → 최근 것부터 { at: 시각, t: 제목, u: 상세 조사가 바뀐 대학 } */
export function parseLog(out) {
  return out.split('\x01').slice(1).map((b) => {
    const [head, ...files] = b.split('\n'), i = head.indexOf('\x02'), t = head.slice(i + 1).trim();
    const u = files.map((f) => f.match(/^public\/univinfo\/(.+)\.json$/)?.[1]).filter((x) => x && x !== 'index');
    return { at: head.slice(0, i), t: /[가-힣]/.test(t) ? t : '대학 자료 수정', u };
  });
}

export function univUpdates(n = 14) {
  try {
    return parseLog(execFileSync('git', ['-c', 'core.quotepath=off', 'log', `-${n}`, '--format=%x01%cI%x02%s', '--name-only', '--', ...PATHS], { cwd: new URL('../', import.meta.url), encoding: 'utf8' }));
  } catch (e) {
    console.warn('대학 자료 업데이트 기록 없음:', e.message);
    return [];
  }
}
