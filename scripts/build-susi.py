#!/usr/bin/env python3
"""수시 입결(2024~2026학년도)을 앱에서 쓰는 작은 JSON으로 바꾼다.

실행: python3 -I scripts/build-susi.py <J-D.json> <J-R.json> <동국2025.txt> <인천2026가이드북.txt> public/ipsi/susi.json
- J-D, J-R: 대전가오고 이종필 교사의 '2027 수시 상담 노트'에 든 자료(대학어디가 공시 기반, 자유 이용 허락)
- 나머지: 그 파일에서 비어 있던 곳을 채우는 대학 공식 입시결과(pdftotext -layout 결과)
한 해 = [모집, 경쟁률, 충원, 50%컷, 70%컷] 또는 뒤에 [최종등록자 평균]을 붙인 6칸
"""
import collections
import json
import re
import sys

if len(sys.argv) != 6:
    sys.exit(__doc__)
D, R = (json.load(open(p, encoding='utf8')) for p in sys.argv[1:3])
dgu, inu = (open(p, encoding='utf8').read() for p in sys.argv[3:5])

UNI = {'건국대(글)': '건국대(글로컬)', '고려대(세)': '고려대(세종)', '동국대(W)': '동국대(WISE)', '상명대(천)': '상명대(천안)', '연세대(미)': '연세대(미래)',
       '전남대(여)': '전남대(여수)', '한국외대(글)': '한국외대(글로벌)', '한양대(에)': '한양대(ERICA)', '홍익대(세)': '홍익대(세종)'}
REG = {'서울15': '서울', '경기': '경기·인천', '인천': '경기·인천', '대전': '대전·충청', '충남': '대전·충청', '충북': '대전·충청', '광주전남': '전라', '전북': '전라',
       '대구경북': '대구·경북', '부산울산경남': '부산·울산·경남'}
HY = ['인문', '자연', '의학', '예체능', '통합']
BIO = re.compile(r'^(?!철학).*(생명|바이오|생물|생화학|(?<!자)유전공|유전체)')
WOMEN = re.compile(r'(여대|여자대학교)$')  # 전남대(여)는 여수캠퍼스라 남는다

clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'[・․‧•ㆍ⋅]', '·', s)).strip()
key = lambda s: re.sub(r'[\s·]', '', clean(s))

elig_src = {R['jhs'][r[2]]: R['elig'][r[6]] for r in R['rows']}
def elig(name):
    """0 일반, 1 지역인재, 2 그 밖(기회균형·특수 목적)"""
    if re.search(r'기균|기회|농어촌|저소득|보훈|고른|사회통합|고운사회|다문화|케어', name) or elig_src.get(name) in ('특별전형', '기회균형'):
        return 2
    if re.search(r'목회|교역|교회|기독|크리스|신학|불교|목사|선교사|교구|성요셉|재림|코람|대건|가톨릭지도자|달란트|계약학과|군사|국방|국가안보|사이버|영농|선원|체육|실기|창업|학석사|드론|어학', name):
        return 2
    if elig_src.get(name) == '지역인재' or re.search(r'^지역(?!균형)|지역인재|(강원|경북|대구|광주|전남|충남|전북)인재|전남교육감', name):
        return 1
    return 0

pos = lambda v: v if isinstance(v, (int, float)) and v > 0 else None
def num(v):
    return None if v is None else int(v) if v == int(v) else round(v, 2)

region = {}
for g, ids in D['ru'].items():
    for i in ids:
        region.setdefault(i, REG.get(g, g))

tree = collections.defaultdict(dict)   # (대학, 학과) → {(전형유형, 전형명): {연도: 값}}
votes = collections.defaultdict(collections.Counter)
regs = {}
for k, rows in D['cells'].items():
    ui, hi, y = map(int, k.split('|'))
    if y not in (2024, 2025, 2026) or WOMEN.search(D['univs'][ui]):
        continue
    u = UNI.get(D['univs'][ui], D['univs'][ui])
    regs[u] = region[ui]
    d = (u, clean(D['haks'][hi]))
    for r in rows:
        j = clean(re.sub(r"^(교과|종합)\((.*)\)$", r'\2', D['jungs'][r[1]])).strip("'")
        votes[d][r[2]] += 1
        tree[d].setdefault((r[0], j), {}).setdefault(y, [num(r[3]), None if (r[4] or 0) > 300 else num(r[4]), num(r[5]), num(pos(r[8])), num(pos(r[9]))])

find = {(u, key(h)): (u, h) for u, h in tree}
filled = collections.Counter()
def put_avg(u, h, typ, jung, y, avg):
    """등급이 비어 있는 해에 최종등록자 평균만 덧붙인다"""
    d = find.get((u, key(h)))
    v = d and tree[d].get((typ, jung), {}).get(y)
    if not v:
        filled[f'{u} {y} {typ} 못 찾음'] += 1
        print('  못 찾음:', u, y, typ, h)
    elif v[4] is None:
        v[3:] = [None, None, avg]  # 원본은 평균을 50%컷 칸에 넣은 해가 있어서 비운다
        filled[f'{u} {y} {typ}'] += 1

# ── 동국대 2025: 종합은 전 과목 평균, 교과는 다른 해 컷과 같은 '반영교과 상위 10과목' 평균
for head, typ, jung in (('■ [학생부종합] Do Dream', '종합', 'Do Dream'), ('■ [학생부교과] 학교장추천인재', '교과', '학교장추천')):
    part = dgu[dgu.index(head):]
    part = part[:re.search(r'^\s*1\) 학생부', part, re.M).start()]
    for ln in part.splitlines():
        m = re.match(r'\s*(.*?)\s+(\d+)\s+([\d,]+)\s+(\d+\.\d\d)\s+(\d\.\d\d)\s+(\d\.\d\d)(?:\s+(\d\.\d\d)\s+\d\.\d\d)?', ln)
        if m:
            put_avg('동국대', re.split(r'\s{2,}|(?<=바이오) |(?<=시스템) |(?<=불교) |(?<=첨단) |(?<=융합) |(?<=과학) |(?<=공과) |(?<=법과) |(?<=경영) |(?<=예술) |(?<=약학) |(?<=사법) ', m.group(1))[-1], typ, jung, 2025, float(m.group(7) if typ == '교과' else m.group(5)))

# ── 인천대 자기추천 2024·2025: 최종등록자 산술평균 등급
for y in (2024, 2025):
    part = inu[inu.index(f'{y}학년도 학생부종합(자기추천전형)'):]
    part = part[:part.index('합계(평균)')]
    for ln in part.splitlines():
        m = re.match(r'\s*(.*?)\s+(\d+)\s+(\d+)\s+(\d+\.\d\d)\s+(\d\.\d\d)\s+(\d\.\d\d)\s+(\d\.\d\d)\s', ln)
        if m and m.group(1):
            put_avg('인천대', re.split(r'\s{2,}| ', m.group(1))[-1], '종합', '자기추천', y, float(m.group(7)))

# ── 가톨릭대 2025 잠재능력우수자(서류형): 학과, 모집, 경쟁률, 충원, 최종등록자 평균 (이미지 PDF를 옮겨 적음)
CUK25 = '''자유전공학부 16 31.25 10 3.53|국어국문학과 9 17.78 12 3.22|철학과 7 20.14 7 3.30|국사학과 10 23.70 15 3.46|영어영문학부 12 23.25 18 4.90|중국언어문화학과 9 21.89 7 5.13
일어일본문화학과 9 42.44 13 5.54|프랑스어문화학과 8 16.75 20 4.80|사회복지학과 9 20.78 8 3.12|심리학과 12 23.83 10 2.78|사회학과 9 19.00 13 3.26|경영학과 13 25.23 14 3.19
회계학과 14 12.43 9 3.25|국제학부 13 28.08 17 3.42|법학과 9 30.33 4 3.67|경제학과 8 15.00 15 3.72|행정학과 7 17.00 12 3.24|아동학과 7 17.43 3 3.44|화학과 8 26.25 13 3.27
수학과 7 15.00 14 3.39|물리학과 7 10.86 10 3.50|공간디자인·소비자학과 9 26.00 3 3.21|의류학과 9 31.78 2 3.07|식품영양학과 9 37.89 7 3.26|컴퓨터정보공학부 14 27.07 15 3.36
미디어기술콘텐츠학과 11 32.73 5 3.72|정보통신전자공학부 14 18.36 10 3.01|생명공학과 11 38.55 6 2.56|에너지환경공학과 9 34.22 7 2.85|바이오메디컬화학공학과 13 25.69 12 2.63
의생명과학과 9 36.89 8 3.26|인공지능학과 10 17.10 24 3.34|데이터사이언스학과 9 18.56 6 3.23|바이오메디컬소프트웨어학과 7 16.29 5 3.29'''
for it in re.split(r'[|\n]', CUK25):
    h, n, rate, fill, avg = it.rsplit(' ', 4)
    d = find.setdefault(('가톨릭대', key(h)), ('가톨릭대', h))
    if d not in votes:
        votes[d]['통합'] += 1
    tree[d].setdefault(('종합', '잠재능력-서류'), {})[2025] = [int(n), num(float(rate)), int(fill), None, None, float(avg)]
    filled['가톨릭대 2025 종합'] += 1
# 2024 잠재능력우수자(면접형) 최종등록자 평균
CUK24 = '''국어국문학과 3.57|철학과 4.27|국사학과 3.74|영어영문학부 4.71|중국언어문화학과 5.39|일어일본문화학과 5.82|사회복지학과 3.42|심리학과 2.87|사회학과 3.62|특수교육과 3.34|경영학과 4.08
회계학과 3.70|국제학부 4.18|법학과 4.07|경제학과 4.14|행정학과 3.37|화학과 5.01|수학과 3.63|물리학과 3.98|공간디자인·소비자학과 4.07|의류학과 4.00|아동학과 3.84|식품영양학과 3.67|의생명과학과 4.81
컴퓨터정보공학부 3.53|미디어기술콘텐츠학과 4.15|정보통신전자공학부 3.75|생명공학과 2.93|에너지환경공학과 3.47|바이오메디컬화학공학과 2.96|인공지능학과 3.42|데이터사이언스학과 3.80'''
for it in re.split(r'[|\n]', CUK24):
    h, avg = it.rsplit(' ', 1)
    put_avg('가톨릭대', h, '종합', '잠재능력-면접', 2024, float(avg))

# ── 경희대 2026 지역균형: 모집 3명 이하라 어디가에는 없지만 대학이 직접 공개한 50%·70%컷
KHU26 = '''영어영문학과 1.81 1.87|응용영어통번역학과 1.90 2.00|철학과 1.81 1.86|프랑스어학과 1.91 1.91|스페인어학과 3.00 3.00|러시아어학과 2.08 2.08|중국어학과 2.17 2.17|일본어학과 3.21 3.21
한국어학과 2.15 2.20|글로벌커뮤니케이션학부 2.04 2.04|빅데이터응용학과 1.84 1.84|조리&푸드디자인학과 1.38 2.15|한의예과(인문) 1.04 1.07|식품영양학과 1.79 1.84|물리학과 1.58 1.62
지리학과(자연계열) 1.93 1.93|기계공학부 2.36 2.36|원자력공학과 1.72 1.72|화학공학과 1.59 1.59|환경학및환경공학과 1.81 1.81|건축학과 2.07 2.07|전자공학부 반도체공학과 1.68 1.68
생체의공학과 1.50 1.50|컴퓨터공학과 1.72 1.72|인공지능학과 1.66 1.66|소프트웨어융합학과 1.78 1.78|응용수학과 1.86 1.91|응용물리학과 1.85 1.92|우주과학과 1.69 1.69|산업디자인학과 1.56 1.56
시각디자인학과 1.11 1.11|디지털콘텐츠학과 1.40 1.40|스포츠의학과 1.56 1.56|골프산업학과 2.27 2.27|스포츠지도학과 2.60 2.60|태권도학과 2.00 2.00'''
for it in re.split(r'[|\n]', KHU26):
    h, c50, c70 = it.rsplit(' ', 2)
    v = tree[find[('경희대', key(h))]][('교과', '지역균형')][2026]
    assert v[4] is None, h
    v[3:5] = [float(c50), float(c70)]
    filled['경희대 2026 교과'] += 1

def group(d):
    h = d[1]
    if re.match(r'^(의예|의학|치의|한의|수의|약학|제약학|의과대|약학대|한약학)', h):
        return HY.index('의학')
    if BIO.search(h):
        return HY.index('자연')
    return HY.index(votes[d].most_common(1)[0][0])

univs = sorted(regs)
depts = sorted({h for _, h in tree})
jungs = sorted({j for t in tree.values() for _, j in t})
ui, hi, ji = ({x: i for i, x in enumerate(xs)} for xs in (univs, depts, jungs))
rows = []
for d in sorted(tree):
    lines = [[0 if t == '교과' else 1, ji[j], *(ys.get(y, 0) for y in (2024, 2025, 2026))] for (t, j), ys in sorted(tree[d].items())]
    rows.append([ui[d[0]], hi[d[1]], group(d), lines])
out = {'u': [[u, regs[u]] for u in univs], 'h': depts, 'j': [[j, elig(j)] for j in jungs], 'hy': HY, 'd': rows}
s = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
open(sys.argv[5], 'w', encoding='utf8').write(s)
print(len(univs), '개 대학', len(rows), '개 모집단위', sum(len(r[3]) for r in rows), '개 전형,', len(s.encode()) // 1024, 'KB')
print(dict(filled))
