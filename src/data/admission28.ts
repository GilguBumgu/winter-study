// 2028학년도 대입 일정·모집인원(대교협 발표 자료)과 모의고사 출제 범위(EBSi 공식 안내)
import type { ISODate } from '../lib/date';

export const KCUE_URL = 'https://www.kcue.or.kr/_upload/news/2026/04/30/application_ea0382f8ef4d92cda46a7e015aec3fef.pdf';
export const RANGE_URL = 'https://www.ebsi.co.kr/ebs/ent/enta/retrieveExmSchedRngNext.ebs?targetCd=D300';

export const SCHEDULE28: { when: string; from: ISODate; to: ISODate; what: string; note?: string }[] = [
  { when: '2027-08-25', from: '2027-08-25', to: '2027-08-25', what: '8월 모평', note: '기존 9월 모평 자리. 결과 확인 뒤 수시 지원' },
  { when: '9/20(월)–23(목)', from: '2027-09-20', to: '2027-09-23', what: '수시 원서접수', note: '대학마다 3일 이상, 최대 6회' },
  { when: '9/24–12/20', from: '2027-09-24', to: '2027-12-20', what: '수시 전형' },
  { when: '11/18(목)', from: '2027-11-18', to: '2027-11-18', what: '2028 수능' },
  { when: '12/10(금)', from: '2027-12-10', to: '2027-12-10', what: '수능 성적 통지' },
  { when: '12/21(화)까지', from: '2027-12-21', to: '2027-12-21', what: '수시 합격 발표' },
  { when: '12/22–24', from: '2027-12-22', to: '2027-12-24', what: '수시 등록' },
  { when: '2028년 1/3–6', from: '2028-01-03', to: '2028-01-06', what: '정시 원서접수', note: '군별 1회, 대학마다 3일 이상' },
  { when: '1/10–17', from: '2028-01-10', to: '2028-01-17', what: '가군 전형' },
  { when: '1/18–25', from: '2028-01-18', to: '2028-01-25', what: '나군 전형' },
  { when: '1/31–2/7', from: '2028-01-31', to: '2028-02-07', what: '다군 전형' },
  { when: '2/10까지', from: '2028-02-10', to: '2028-02-10', what: '정시 합격 발표' },
  { when: '2/11–14', from: '2028-02-11', to: '2028-02-14', what: '정시 등록' },
  { when: '2/22부터', from: '2028-02-22', to: '2028-02-29', what: '추가모집' },
];

/** [이름, 2028, 2027|null] */
export const TOTAL28: [string, number, number | null][] = [
  ['전체', 348789, 345717], ['수시', 281895, 277583], ['정시', 66894, 68134],
];
/** 전형별 [수도권, 비수도권] */
export const TYPE28: [string, number, number][] = [
  ['수시 교과', 27886, 130105], ['수시 종합', 40786, 43918], ['수시 논술', 11443, 1284], ['정시 수능위주', 42314, 19465],
];

export interface ExamRange { date: ISODate; name: string; by: '교육청' | '평가원'; /** 확률과 통계 누적 범위 */ stat: string; /** 앞 시험보다 새로 들어온 단원 */ added: string; full: boolean }
/** 수학 대수·미적분Ⅰ과 다른 과목은 모든 시험이 전 범위. 달라지는 건 확률과 통계뿐 */
export const RANGES: ExamRange[] = [
  { date: '2027-03-24', name: '3월 학평', by: '교육청', stat: 'Ⅰ. 경우의 수 – 1. 순열과 조합(중복조합까지)', added: '중복순열·같은 것이 있는 순열·중복조합 [12확통01-02]', full: false },
  { date: '2027-05-11', name: '5월 학평', by: '교육청', stat: 'Ⅱ. 확률 – 1. 확률의 뜻과 활용까지', added: '이항정리, 확률의 뜻과 활용 [12확통02-03]', full: false },
  { date: '2027-06-03', name: '6월 모평', by: '평가원', stat: 'Ⅱ. 확률 전체까지', added: '조건부확률 [12확통02-06]', full: false },
  { date: '2027-07-08', name: '7월 학평', by: '교육청', stat: 'Ⅲ. 통계 – 1. 확률분포까지', added: '확률변수, 이항분포, 정규분포 [12확통03-04]', full: false },
  { date: '2027-08-25', name: '8월 모평', by: '평가원', stat: '전 범위', added: '통계적 추정', full: true },
  { date: '2027-10-19', name: '10월 학평', by: '교육청', stat: '전 범위', added: '', full: true },
  { date: '2027-11-18', name: '2028 수능', by: '평가원', stat: '전 범위', added: '', full: true },
];
export const RANGE_SAME: [string, string][] = [
  ['국어', '화법과 언어, 독서와 작문, 문학 전 범위'], ['수학', '대수, 미적분Ⅰ 전 범위 + 확률과 통계(시험별)'], ['영어', '영어Ⅰ, 영어Ⅱ'], ['한국사', '한국사1, 한국사2'], ['통합사회', '통합사회1, 통합사회2 전 범위'], ['통합과학', '통합과학1, 통합과학2 전 범위'],
];
