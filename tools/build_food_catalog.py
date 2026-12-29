"""성장일지 식단용 공개자료 선별. Python 표준 라이브러리만 사용.

공공데이터포털 전국통합식품영양성분정보표준데이터 CSV (UTF-8)
- https://www.data.go.kr/data/15100065/standard.do 원재료성식품
- https://www.data.go.kr/data/15100070/standard.do 음식
- https://www.data.go.kr/data/15100066/standard.do 가공식품 (기관별 전체 CSV)
python tools/build_food_catalog.py 원재료.csv 음식.csv 가공식품.csv > catalog.json
출력은 index.html의 foodRows() 배열에 사용. 교체 전에 중복·표본 검토, 교체 후 sw.js 버전 갱신.
"""
import csv
import json
import math
import re
import sys
import unicodedata
from collections import Counter, defaultdict

FIELDS = ('에너지(kcal)', '탄수화물(g)', '단백질(g)', '지방(g)', '당류(g)')
CATS = ['밥·면·빵','단백질·육류','수산·해산물','계란·유제품','한식·반찬',
        '외식·배달','편의점·간편','채소·과일·견과','음료·카페','간식','소스·기타']
# 검색 첫 화면의 예시 순서. 개인별 즐겨찾기와 기록 빈도는 앱에서 먼저 반영한다.
FIRST = '백미밥 현미밥 달걀삶은것 닭가슴살삶은것껍질제거 바나나생것 김치찌개 아메리카노 김밥 사과생것'.split()
SYNONYMS = {'쌀밥':'백미밥','멥쌀밥_백미':'백미밥','멥쌀밥_현미':'현미밥',
             '닭고기_가슴(껍질 제거)_생것':'닭가슴살_생것 (껍질 제거)',
             '닭고기_가슴(껍질 제거)_구운것(팬)':'닭가슴살_팬에 구운 것 (껍질 제거)',
             '닭고기_가슴(껍질 제거)_삶은것':'닭가슴살_삶은 것 (껍질 제거)',
             '달걀부침(달걀후라이)':'달걀 프라이','돼지고기볶음(제육볶음)':'제육볶음',
             '고구마_찐고구마':'고구마_찐것','감자_찐감자':'감자_찐것',
             '덮밥_돼지고기(제육)':'제육덮밥','달걀_삶은것':'달걀_삶은 것',
             '돼지고기_삼겹살(삼겹살)_구운것(팬)':'삼겹살구이'}
# 공장명·법인 형태를 통일하되 서로 다른 상표는 유지한다.
MAKERS = '씨제이제일제당 서울우유협동조합 매일유업 남양유업 동원에프앤비 동원F&B 롯데웰푸드 롯데칠성음료 코카콜라음료 동아오츠카 삼양식품 빙그레 농심 오뚜기라면 해태제과식품 하림 풀무원식품 비지에프푸드 BGF푸드 오리온 크라운제과 에스피씨삼립 한국야쿠르트 동서식품 대상 청정원 동원홈푸드 CJ제일제당 노브랜드 이마트 한국맥도날드 스타벅스 본아이에프 샤니'.split()
MAKER_ALIAS = {'씨제이제일제당':'CJ제일제당','서울우유협동조합':'서울우유','동원에프앤비':'동원F&B',
               '오뚜기라면':'오뚜기','비지에프푸드':'BGF푸드','롯데제과':'롯데웰푸드','에스피씨삼립':'삼립'}
COMMON = re.compile('^('+'|'.join('신라면 안성탕면 짜파게티 올리브짜파게티 너구리 진라면 삼양라면 불닭볶음면 까르보불닭볶음면 육개장사발면 컵누들 열라면 김치사발면 팔도비빔면 참깨라면 왕뚜껑 새우탕 햇반 오뚜기밥 비비고 참치마요 전주비빔 삼각김밥 김치볶음밥 제육덮밥 김밥 치킨마요 스팸 동원참치 사조참치 동원라이트스탠다드 샐러드 닭가슴살 구운란 반숙란 닭안심 훈제란 두부 연두부 순두부 풀무원 고단백 프로틴 그릭요거트 요플레 서울우유 바나나맛우유 초코에몽 매일우유 아몬드브리즈 두유 검은콩 베지밀 닥터유 셀렉스 더단백 테이크핏 매일바이오 다논 포카리스웨트 게토레이 코카콜라 펩시 칠성사이다 핫식스 몬스터에너지 레드불 스타벅스 맥심 빽다방 이디야 메가커피 컴포즈커피 카페라떼 맥도날드 노브랜드 버거킹 롯데리아 맘스터치 써브웨이 초코파이 새우깡 포카칩 오레오 꼬깔콘 메로나 월드콘 빼빼로 오감자 맛동산 허니버터칩 오예스 홈런볼 바밤바 설레임 초코송이 마이쮸 프링글스 통밀식빵 식빵 치즈 치킨 떡볶이 고구마 고등어 연어 참치 저지방 오트밀 그래놀라 현미밥'.split())+')')
DIET = re.compile('닭가슴살|닭안심|프로틴|단백질|그릭요거|샐러드|저당|도시락|삼각김밥|샌드위치|포케|오트밀|현미밥|곤약밥|통밀|두유|김밥|만두|돈까스|불닭|다이어트|고단백|단백바|모짜렐라|요구르트|저지방|아메리카노|카페라떼|참치마요|마라샹궈|비빔밥|떡볶이|햄버거|고등어|연어')
EXCLUDE = re.compile('업소용|급식용|업무용|수출용|급식전용|수출전용|이유식|유아식|유아용|분유|어린이용|사료|용김$|벌크|베이스$|원액$|냉동생지|파우더믹스|^\\d+월도시락|^기타|^가공식품|해당없음')
def key(s):
    return re.sub('[^가-힣a-z0-9]', '', unicodedata.normalize('NFKC', s).lower())

def product_brand(r):
    for field in ['유통업체명','제조사명','수입업체명']:
        b = r.get(field,'').strip()
        if not b or b in ('해당없음','기타','없음','해당 없음','-'): continue
        b = re.sub(r'주식회사|㈜|\(주\)|농업회사법인|유한회사|\s+', '', b)
        for m in MAKERS:
            if b.startswith(m) and (m==b or '공장' in b or '지점' in b or m in ('비지에프푸드','씨제이제일제당')):
                b = m
                break
        b = re.sub(r'제?\d*공장$', '', b)
        if b and len(b)<=18: return MAKER_ALIAS.get(b,b)
    return ''

def display(r, kind):
    name = re.sub(r'\s+', ' ',r['식품명']).strip()
    brand = ''
    if kind=='P':
        brand = product_brand(r)
        if not brand or len(name)>40 or EXCLUDE.search(key(name)) or not re.search('[가-힣]',name):return '', ''
    elif kind=='D':
        brand = r.get('업체명','').strip()
        if brand in ('해당없음','없음','-'): brand=''
        parts = name.split('_')
        if len(parts)>1 and (brand or parts[0] in ('커피','기타차','과ㆍ채주스')):
            if parts[1]=='간편조리세트' and len(parts)>2: parts=parts[2:]+['간편조리세트']
            elif brand or parts[0]=='커피': parts=parts[1:]
            name='_'.join(parts)
        name = name.replace('아이스(ICED)','아이스').replace('핫(HOT)','핫')
    name = SYNONYMS.get(name,name).replace('_',' · ')
    return name,brand

def classify(kind, group, name, brand):
    if re.match('달걀|계란|구운란|훈제란|반숙란|메추리알',name):return 3
    if kind=='R':
        if group=='육류':return 1
        if group in ('어패류 및 기타 수산물','해조류'):return 2
        if group in ('난류','우유류'):return 3
        if group=='곡류':return 0
        if group=='차류':return 8
        if group in ('기타','유지류','조미료류','당류'):return 10
        return 7
    if group in ('음료류','음료 및 차류','주류'):return 8
    if group in ('유가공품류','알가공품류'):return 3
    if group in ('빙과류','유제품류 및 빙과류','코코아가공품류 또는 초콜릿류'):return 9
    if group in ('조미식품','장류','장류, 양념류','식용유지류','당류','잼류'):return 10
    if kind=='D':
        if '간편조리세트' in name:return 6
        if re.search('피자|버거|치킨|배달',name) or brand in ('맥도날드','맘스터치','버거킹','롯데리아'):return 5
        if group in ('밥류','면 및 만두류','죽 및 스프류','곡류, 서류 제품'):return 0
        if group=='빵 및 과자류':return 0 if re.search('빵|식빵|베이글|바게트|샌드위치',name) else 9
        if group=='젓갈류':return 2
        return 4
    if group=='식육가공품 및 포장육' or re.search('단백질|프로틴|닭가슴살|두부',name):return 1
    if group=='수산가공품류':return 2
    if group in ('면류','즉석식품류'):return 6
    if group=='과자류·빵류 또는 떡류':return 0 if re.search('빵|식빵|베이글|바게트|샌드위치',name) else 9
    if group=='농산가공식품류':return 7
    return 6

def candidate(r):
    code = r['식품코드']
    kind = code[:1]
    if not re.fullmatch('[DRP][A-Z0-9-]+', code) or r['출처코드'] not in ('1','2','3'):return
    group = r['식품대분류명']
    if group.startswith(('특수','건강기능')) or '급식' in r['식품기원명']:return
    base = r['영양성분함량기준량'].lower()
    if base not in ('100g','100ml'):return
    try: nums = [float(r[k]) for k in FIELDS]
    except ValueError: return
    if any(not math.isfinite(n) or n<0 for n in nums):return
    kcal,c,p,f,s = nums
    if s>c or c+p+f>101 or max(c,p,f)>100 or kcal>910:return
    # 100 기준 수치와 한 포장 값이 혼재한 것으로 의심되는 행은 보수적으로 제외.
    if abs(kcal-(4*(c+p)+9*f))>max(8,kcal*.24) or (kcal==0 and (p>=2 or f>=1)):return
    if group=='음료류' and base=='100ml' and (kcal>140 or c>29):return
    unit=base[3:]
    weight = re.fullmatch(r'(\d+(?:\.\d+)?)\s*(g|ml)',r.get('식품중량','').lower().strip())
    size=float(weight[1]) if weight and weight[2]==unit else 100.0
    if size<=0 or size>3000:return
    if kind=='P' and (not weight or weight[2]!=unit or size>1500):return
    # 고형 음식에 부피만 제공된 경우 밀도 환산을 가정하지 않는다.
    if kind=='D' and unit=='ml' and group not in ('음료 및 차류','국 및 탕류','찌개 및 전골류','죽 및 스프류','유제품류 및 빙과류','장류, 양념류'):
        return
    name,brand=display(r,kind)
    if len(key(name))<1 or re.search(r'[?？<>�\x00-\x1f]',name+brand):return
    if not re.fullmatch(r'\d{4}-\d\d-\d\d',r['데이터생성일자']):return
    cat=classify(kind,group,name,brand)
    nums=[int(v) if v.is_integer() else v for v in nums]
    row = [code,name,brand,cat,unit,int(size) if size.is_integer() else size,
           *nums,int(r['출처코드']),r['데이터생성방법명'],r['데이터생성일자']]
    # 수산물의 채취 지역/월과 포장 크기는 별도 음식으로 세지 않는다.
    stem=re.sub(r' · [^·]+ · \d+월$', '',name) if kind=='R' else name
    stem=re.sub(r'\s*\(?\s*\d+(?:\.\d+)?\s*(?:[mk]?g|ml|l)\s*\)?(?=$|\s)','',stem,flags=re.I)
    if kind=='D' and brand:
        stem=re.sub(r'\s*\((L|M|S|R|XL|규격|대|중|소|Grande|Tall|Venti)\)$','',stem,flags=re.I)
    stem=key(stem).replace('계란','달걀').replace('짜장','자장').replace('쇠고기','소고기')
    if not stem:return
    if kind=='D' and not brand and name.count(' · ')==1:
        a,b=name.split(' · ')
        if a in ('국밥','덮밥','볶음밥','초밥','찌개','전골','국수','비빔밥','파전','탕','겉절이','냉채','보쌈','김치찌개','새우튀김','김밥','볶음','된장국','북어국','우동','잡채','칼국수','짬뽕','순두부찌개','삼각김밥','자장면'):
            stem=key(b+a).replace('계란','달걀').replace('짜장','자장').replace('쇠고기','소고기')
    if kind=='P' and unit=='g' and '포카리스웨트' in stem:return
    if kind=='P' and re.search('삼각김밥(용)?김|김밥용|기획팩|전용상품|대용량|업소전용',stem):return
    # 시판 상품은 제조처별 차이가 있지만 같은 이름의 위탁생산품이 많다.
    # 상표가 뚜렷한 외식은 업체별로, 가공식품은 동일 제품명당 한 항목만 남긴다.
    identity=(key(brand) if kind=='D' and brand else '',stem)
    if kind=='P':
        preferred=bool(COMMON.search(stem))
        utility=bool(DIET.search(stem))
        recognized=bool(brand in MAKERS or brand in MAKER_ALIAS.values() or brand in ('삼립','오뚜기','팔도','롯데웰푸드','빙그레','광동제약','풀무원','CJ제일제당','동원F&B','서울우유','하이트진로','스타벅스','정식품','매일유업','대상','삼양식품','롯데칠성음료','남양유업','동아오츠카','샘표식품','샘표','사조대림','하림','다향오리','아워홈','한국야쿠르트','hy','동서식품','해태아이스크림','동원산업','오리온','한국코카콜라','농심','농심태경','코카콜라음료'))
        score=preferred*34+utility*19+recognized*20+min(6,max(0,int(row[13][:4])-2019))*2
        score+=int(30<=size<=550)*6+int(50<=size<=300)*4-min(20,len(stem))
        if re.search('컵라면|봉지라면|라면|유탕면|짜장|짜파게티|짬뽕|비빔면|불닭|너구리',stem) and size>240:score-=26
        if re.search('^마라샹궈$|아이시스|삼다수|미네랄워터|육개장사발면|올리브짜파게티|구운계란|구운달걀|구운란|훈제란|반숙란|^제육덮밥$|^김치볶음밥$|^땅콩버터$|^생수$|^오트밀$|^닭가슴살스테이크$|^돼지국밥$|^짜장면$|^시리얼$|^미숫가루$|^고등어구이$|^라면땅$|^닭가슴살샐러드$',stem):score+=32
        if re.search('^포카리스웨트$|^코카콜라제로$|^신라면$|^햇반$',stem) and size<=550:score+=24
        if re.search('닭가슴살|그릭요거트|마라샹궈',stem) and len(stem)>8:score-=12
        if re.search('^(new|리뉴얼|더커진|점보|기획|더블업|증정|[0-9]{3,})',stem):score-=10
    else:
        score=200+int(kind=='R')*6+int(r['데이터생성방법명']=='분석')*6
        if kind=='D' and '음료' in group:score+=int(unit=='ml')*4
        if kind=='D' and '음료' not in group:score+=int(unit=='g')*4
    return identity,(score,row[13],code),row

def build(paths):
    winners={}
    stats=Counter()
    for path in paths:
        with open(path,encoding='utf-8-sig',newline='') as f:
            for r in csv.DictReader(f):
                stats['원본']+=1
                item=candidate(r)
                if not item:continue
                identity,rank,row=item
                stats['조건통과']+=1
                if identity not in winners or rank>winners[identity][0]:winners[identity]=(rank,row)
    result=[]
    seen=set()
    variants=set()
    groups=defaultdict(list)
    for rank,row in sorted(winners.values(),key=lambda x:x[0],reverse=True):
        if row[0] in seen:continue
        if not row[2]:
            forms={key(row[1])}
            if row[1].count(' · ')==1: forms.add(key(''.join(row[1].split(' · ')[::-1])))
            if variants & forms:continue
            variants.update(forms)
        seen.add(row[0])
        if row[0].startswith('P'):groups[row[3]].append((rank,row))
        else:result.append(row)
    stats['대표후보']=len(seen)
    # 특정 종류의 상품이 검색 후보를 독점하지 않도록 분야별로 상위 제품을 뽑는다.
    ratios=[.05,.14,.05,.10,.01,.01,.25,.045,.16,.145,.04]
    count=10000-len(result)
    pool=[]
    for cat,items in groups.items():
        for i,(rank,row) in enumerate(items):
            pool.append((rank[0] - 32*i/(count*ratios[cat]),rank,row))
    result.extend(item[2] for item in sorted(pool,reverse=True)[:count])
    def order(f):
        k=key(f[1])
        return (FIRST.index(k) if not f[2] and k in FIRST else 99, bool(f[2]),len(k),k,f[2])
    result.sort(key=order)
    assert len(result)==len(set((key(f[2]),key(f[1])) for f in result))==10000
    print(stats, Counter(f[0][0] for f in result), Counter(CATS[f[3]] for f in result),file=sys.stderr)
    return result

if __name__=='__main__':
    rows=build(sys.argv[1:])
    print('[\n'+',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in rows)+'\n]')
