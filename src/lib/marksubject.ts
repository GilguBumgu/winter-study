import type { SubjectId } from '../types';
/** 채점 화면에 있는 과목 */
export const MARK_SUBJECTS: { value: SubjectId; label: string }[] = [
  { value: 'kor', label: '국어' },
  { value: 'math', label: '수학' },
  { value: 'sci', label: '통합과학' },
];
export const markSubject = (p: URLSearchParams): SubjectId => MARK_SUBJECTS.find((m) => m.value === p.get('s'))?.value ?? 'math';
