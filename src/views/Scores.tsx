import { GradesSection } from '../components/Grades';
import { SusiSection } from '../components/Admission';
import { JungsiSection } from '../components/Jungsi';
import { UnivFinder } from '../components/UnivFinder';
import { Seg } from '../components/ui';

/** 성적 탭: 성적 분석(내신·모의고사·대학 기준 계산) + 대학 찾기(3개년 입결) */
export default function Scores({ params }: { params: URLSearchParams }) {
  const tab = params.get('v') === 'find' ? 'find' : 'mine';
  return (
    <div className="page fade-in">
      <div className="page-head">
        <div>
          <h1>성적</h1>
          <p>{tab === 'mine' ? '내 성적을 모으고 대학마다 다른 방식으로 다시 계산해요.' : '최근 3년 수시 결과를 내 내신과 비교해요.'}</p>
        </div>
      </div>
      <Seg value={tab} label="성적 화면" onChange={(v) => { window.location.hash = v === 'find' ? '/grades?v=find' : '/grades'; }}
        options={[{ value: 'mine', label: '성적 분석' }, { value: 'find', label: '대학 찾기' }]} />
      {tab === 'mine' ? <><GradesSection /><SusiSection /><JungsiSection /></> : <UnivFinder />}
    </div>
  );
}
