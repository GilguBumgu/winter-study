import type { SubjectId } from '../types';
/** 채점 화면에 있는 과목 */
export const MARK_SUBJECTS: { value: SubjectId; label: string }[] = [
  { value: 'kor', label: '국어' },
  { value: 'math', label: '수학' },
  { value: 'sci', label: '통합과학' },
];
/** 채점 메뉴: 과목 + 오답노트(안에서 다시 과목) */
export const MARK_MENU: { value: string; label: string; to: string }[] = [...MARK_SUBJECTS.map((m) => ({ ...m, to: `mark?s=${m.value}` })), { value: 'note', label: '오답노트', to: 'mark?v=note' }];
export const isNoteView = (p: URLSearchParams) => p.get('v') === 'note';
export const markMenu = (p: URLSearchParams): string => (isNoteView(p) ? 'note' : markSubject(p));
export const markSubject = (p: URLSearchParams): SubjectId => MARK_SUBJECTS.find((m) => m.value === p.get('s'))?.value ?? 'math';
