// 올해(2027학년도) 입시에서 이미 나온 숫자. 합격선은 아직 없고 수시 경쟁률·수능 결과만 있다. (확인: 2026-12-28)
export interface Rate27 { u: string; /** 교과 [올해, 작년] */ gyo: [number, number | null] | null; jong: [number, number | null]; src: number }

const V = 'https://www.veritas-a.com/news/articleView.html?idxno=';
export const veritas = (id: number) => `${V}${id}`;
/** 상위권 비교 기사: 교과 627654, 종합 627685 */
export const SRC_GYO = 627654, SRC_JONG = 627685;

/** 정원 내 대표 전형 기준. 작년 값이 null이면 기사에 없던 것 */
export const RATE27: Rate27[] = [
  { u: '인하대', gyo: [6.31, 8.99], jong: [10.54, 11.34], src: SRC_JONG },
  { u: '서강대', gyo: [13.01, 10.85], jong: [14.77, 13.86], src: SRC_GYO },
  { u: '건국대', gyo: [9.85, 9.99], jong: [20.81, 21.26], src: SRC_GYO },
  { u: '동국대', gyo: [9.74, 12.2], jong: [15.32, 17.21], src: SRC_GYO },
  { u: '한양대', gyo: [8.37, 10.22], jong: [19.41, 21.04], src: SRC_GYO },
  { u: '한국외대', gyo: [7.91, 5.97], jong: [10.99, 10.33], src: SRC_GYO },
  { u: '성균관대', gyo: [7.62, 9.6], jong: [18.74, 20.02], src: SRC_GYO },
  { u: '서울시립대', gyo: [7.11, 11.27], jong: [19.6, 20.39], src: SRC_GYO },
  { u: '경희대', gyo: [7.1, 8.18], jong: [15.26, 16.71], src: SRC_GYO },
  { u: '중앙대', gyo: [6.12, 8.49], jong: [20.83, 18.14], src: SRC_GYO },
  { u: '고려대', gyo: [5.66, 6.94], jong: [14.63, 15.55], src: SRC_GYO },
  { u: '연세대', gyo: [4.86, 6.28], jong: [10.32, 11.18], src: SRC_GYO },
  { u: '서울대', gyo: null, jong: [7.12, 7.96], src: SRC_JONG },
  { u: '가천대', gyo: [11.56, null], jong: [27.65, null], src: 627551 },
  { u: '세종대', gyo: [8.91, null], jong: [14.73, null], src: 627529 },
  { u: '숭실대', gyo: [6.48, 8.18], jong: [20.3, 16.99], src: 627531 },
  { u: '명지대', gyo: [7.22, null], jong: [22.29, null], src: 627587 },
  { u: '아주대', gyo: [5.5, null], jong: [14.27, null], src: 627555 },
  { u: '국민대', gyo: [5.25, null], jong: [14.39, null], src: 627571 },
  { u: '부산대', gyo: [11.1, 10.08], jong: [9.64, 9.46], src: 627553 },
  { u: '경북대', gyo: [8.26, null], jong: [17.94, null], src: 627559 },
  { u: '국립부경대', gyo: [5.61, null], jong: [19.55, null], src: 627574 },
];
