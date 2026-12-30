import { logoOf } from '../data/logos';
/** 대학 로고. 파일이 없는 대학은 이름 첫 글자 */
export function ULogo({ u, size = 30 }: { u: string; size?: number }) {
  const id = logoOf(u);
  return (
    <span className="ulogo" aria-hidden="true" style={{ width: size, height: size }}>
      {id ? <img src={`${import.meta.env.BASE_URL}univs/${id}.webp`} alt="" loading="lazy" decoding="async" /> : u.replace(/^국립|^서울(?=.{2})/, '')[0]}
    </span>
  );
}
