// 지시서 7장 '테스트해야 할 경우' — npm test (TZ=Asia/Seoul)
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAway, endAtLastSeen, markDict, pauseTimer, resumeTimer, startTimer, stopTimer, timerElapsedMs } from '../lib/actions';
import { currentFocusMs, maxFocusMs, msOn, studyDay } from '../lib/studyday';
import { courseStatus } from '../lib/stats';
import { createInitialState, loadState, loadProblem } from '../storage';
import type { AppState } from '../types';

const at = (s: string) => new Date(s).getTime();
let st: AppState;
beforeEach(() => { st = createInitialState(); st.sessions = []; st.timer = null; });

describe('새벽 5시 경계', () => {
  it('4:50에 시작해 5:10에 끝낸 세션은 두 날짜로 나뉜다', () => {
    startTimer(st, 'math', at('2027-01-05T04:50:00+09:00'));
    stopTimer(st, at('2027-01-05T05:10:00+09:00'));
    expect(st.sessions).toHaveLength(1);
    expect(msOn(st.sessions, '2027-01-04') / 60000).toBe(10);
    expect(msOn(st.sessions, '2027-01-05') / 60000).toBe(10);
  });
  it('새벽 4시는 전날 공부일', () => {
    expect(studyDay(at('2027-01-05T04:00:00+09:00'))).toBe('2027-01-04');
    expect(studyDay(at('2027-01-05T05:00:00+09:00'))).toBe('2027-01-05');
  });
});

describe('15초 이어가기', () => {
  it('정지 후 10초 만에 재시작하면 최대 집중 시간이 이어진다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    pauseTimer(st, t0 + 30 * 60000);
    resumeTimer(st, t0 + 30 * 60000 + 10_000);
    pauseTimer(st, t0 + 60 * 60000 + 10_000);
    expect(maxFocusMs(st.sessions, '2027-01-05') / 60000).toBe(60);
  });
  it('20초 뒤 재시작하면 끊긴다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    pauseTimer(st, t0 + 30 * 60000);
    resumeTimer(st, t0 + 30 * 60000 + 20_000);
    pauseTimer(st, t0 + 50 * 60000 + 20_000);
    expect(maxFocusMs(st.sessions, '2027-01-05') / 60000).toBe(30);
  });
  it('지금 집중 구간도 15초 규칙으로 이어서 센다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    pauseTimer(st, t0 + 600_000);
    resumeTimer(st, t0 + 605_000);
    expect(currentFocusMs(st.sessions, st.timer, t0 + 905_000)).toBe(900_000);
  });
});

describe('새로고침 복원', () => {
  it('저장된 상태를 다시 읽어도 시작 시각 기준으로 시간이 맞다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'sci', t0);
    const reloaded: AppState = JSON.parse(JSON.stringify(st));
    expect(timerElapsedMs(reloaded, t0 + 3_723_000)).toBe(3_723_000);
  });
});

describe('딴짓 방지', () => {
  it('탭을 1분 벗어났다 돌아오면 자동 일시정지되고 그 1분은 빠진다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    st.timer!.hiddenAt = t0 + 20 * 60000;
    const away = applyAway(st, t0 + 21 * 60000, 30);
    expect(away).toBe(60000);
    expect(st.timer!.runningSince).toBeNull();
    expect(msOn(st.sessions, '2027-01-05', st.timer, t0 + 21 * 60000) / 60000).toBe(20);
  });
  it('20초만 벗어났으면 그대로 이어진다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    st.timer!.hiddenAt = t0 + 60000;
    expect(applyAway(st, t0 + 80000, 30)).toBe(0);
    expect(st.timer!.runningSince).toBe(t0);
  });
  it('인강을 골라 둔 타이머는 다른 앱에서 강의를 봐도 멈추지 않는다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0, { courseId: 'kickoff-algebra', lecture: 5 });
    st.timer!.hiddenAt = t0 + 60000;
    expect(applyAway(st, t0 + 40 * 60000, 30)).toBe(0);
    expect(st.timer!.runningSince).toBe(t0);
  });
  it('영어 타이머에서 사전을 열고 10분 보고 와도 공부시간으로 인정', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'eng', t0);
    markDict(st, t0 + 5 * 60000);
    st.timer!.hiddenAt = t0 + 5 * 60000;
    expect(applyAway(st, t0 + 15 * 60000, 30)).toBe(0);
    expect(st.timer!.runningSince).toBe(t0);
    expect(msOn(st.sessions, '2027-01-05', st.timer, t0 + 15 * 60000) / 60000).toBe(15);
    expect(st.timer!.dictSince).toBeUndefined();
  });
  it('사전은 한 번에 30분까지만 인정, 그 뒤는 빠진다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'eng', t0);
    markDict(st, t0); st.timer!.hiddenAt = t0;
    expect(applyAway(st, t0 + 50 * 60000, 30)).toBe(20 * 60000);
    expect(st.timer!.runningSince).toBeNull();
    expect(msOn(st.sessions, '2027-01-05', st.timer, t0 + 50 * 60000) / 60000).toBe(30);
  });
  it('사전 인정은 영어 타이머에서만, 한 번 돌아오면 끝', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    markDict(st, t0);
    expect(st.timer!.dictSince).toBeUndefined();
    stopTimer(st);
    startTimer(st, 'eng', t0);
    markDict(st, t0); st.timer!.hiddenAt = t0; applyAway(st, t0 + 60000, 30);
    st.timer!.hiddenAt = t0 + 2 * 60000;
    expect(applyAway(st, t0 + 4 * 60000, 30)).toBe(2 * 60000);
  });
  it('9시간 경고에서 "네" → 마지막으로 본 시각에서 끝난다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00');
    startTimer(st, 'math', t0);
    st.timer!.lastSeen = t0 + 2 * 3600_000;
    endAtLastSeen(st);
    expect(st.timer).toBeNull();
    expect(msOn(st.sessions, '2027-01-05') / 3600_000).toBe(2);
  });
});

describe('강좌 상태', () => {
  it('강좌를 완강하면 다음 강좌가 진행중으로 바뀐다', () => {
    const k = st.courses.find((c) => c.id === 'kickoff-algebra')!;
    expect(courseStatus(st, st.courses.find((c) => c.id === 'kickoff-calc1')!)).toBe('예정');
    for (let n = 1; n <= k.totalLectures!; n++) st.progress[k.id].done[n] = '2027-01-05';
    expect(courseStatus(st, k)).toBe('완강');
    expect(courseStatus(st, st.courses.find((c) => c.id === 'kickoff-calc1')!)).toBe('진행중');
  });
});

describe('저장소가 비었거나 깨졌을 때', () => {
  it('비어 있으면 초기 데이터로 시작', () => {
    localStorage.clear();
    const s = loadState();
    expect(s.courses.length).toBeGreaterThan(10);
    expect(loadProblem).toBeNull();
  });
  it('깨져 있으면 죽지 않고 초기화 안내', () => {
    localStorage.setItem('winter-study:v1', '{깨진');
    const s = loadState();
    expect(s.courses.length).toBeGreaterThan(10);
    expect(loadProblem).toMatch(/손상/);
    expect(localStorage.getItem('winter-study:v1:broken')).toBe('{깨진');
  });
});

describe('두 기기에서 같은 타이머', () => {
  it('다른 기기가 먼저 닫은 구간은 한 번만 센다', () => {
    const t0 = at('2027-01-05T10:00:00+09:00'), m = 60_000;
    startTimer(st, 'math', t0);
    st.sessions.push({ id: `s${t0}`, subject: 'math', date: '2027-01-05', start: t0, end: t0 + 10 * m, minutes: 10 });
    expect(msOn(st.sessions, '2027-01-05', st.timer, t0 + 12 * m) / m).toBe(12);
    stopTimer(st, t0 + 20 * m);
    expect(st.sessions).toHaveLength(1);
    expect(msOn(st.sessions, '2027-01-05') / m).toBe(20);
  });
});
