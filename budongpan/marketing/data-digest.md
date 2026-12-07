# 콘텐츠용 실데이터 요약 (CADENCE live.json, 갱신 2026-12-08T01:01+09:00)

모든 숫자는 아래 출처 그대로. 금액 원자료 단위는 만 원, 여기서는 억 원으로 바꿔 적음. 평당가는 연면적 3.3㎡당 만 원.

## 서울 빌딩(상업업무용) 실거래 — 출처: 국토교통부 상업업무용 부동산 매매 신고 자료
- 대상 기간: 계약 월 2026-11, 2026-12 (국토부 API 를 계약 연월로 받음). 12/8까지 신고된 것만이라, 신고 기한(계약 후 30일)이 남은 11월 계약분은 더 늘어날 수 있음. '11~12월 신고분'이라고 쓰지 말 것
- 건수 117건, 거래 총액 1.38조 원

### 큰 거래 TOP 12
(자료는 지번 일부가 가려져 있어 건물 이름·정확한 위치는 알 수 없음. '용도'는 신고 자료상 건물 주용도)
| 순위 | 구·동 | 용도 | 용도지역 | 연면적㎡ | 대지㎡ | 준공 | 금액 | 연면적 평당(만 원) | 매수→매도 | 계약일 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 중구 서소문동 | 제2종근린생활 | 일반상업 | 59,500 | 3,525 | 2002 | 6,975억 원 | 3,875 | 법인←법인 | 2026.11.27 |
| 2 | 종로구 종로5가 | 숙박 | 일반상업 | 8,586 | 1,074 | 2026 | 755억 원 | 2,907 | 법인←개인 | 2026.11.27 |
| 3 | 영등포구 여의도동 | 업무 | 일반상업 | 7,124 | 793 | 1995 | 480억 원 | 2,227 | 법인←법인 | 2026.11.18 |
| 4 | 강남구 역삼동 | 제2종근린생활 | 제3종일반주거 | 1,042 | 452 | 1986 | 280억 원 | 8,880 | 법인←개인 | 2026.11.09 |
| 5 | 강남구 신사동 | 제2종근린생활 | 제2종일반주거 | 1,117 | 418 | 2009 | 212억 원 | 6,274 | 법인←개인 | 2026.11.02 |
| 6 | 강남구 신사동 | 제1종근린생활 | 제3종일반주거 | 921 | 365 | 1989 | 185억 원 | 6,654 | 법인←법인 | 2026.11.19 |
| 7 | 강남구 신사동 | 제2종근린생활 | 제3종일반주거 | 807 | 358 | 1986 | 181억 원 | 7,414 | 법인←법인 | 2026.11.19 |
| 8 | 서초구 양재동 | 제2종근린생활 | 제3종일반주거 | 2,063 | 603 | 1990 | 175억 원 | 2,805 | 법인←개인 | 2026.11.03 |
| 9 | 관악구 봉천동 | 제2종근린생활 | 제3종일반주거 | 3,243 | 592 | 1996 | 161억 원 | 1,641 | 법인←법인 | 2026.11.16 |
| 10 | 강서구 등촌동 | 숙박 | 준공업 | 2,396 | 511 | 2014 | 155억 원 | 2,141 | 법인←법인 | 2026.11.27 |
| 11 | 중구 충무로2가 | 업무 | 일반상업 | 2,281 | 345 | 1971 | 154억 원 | 2,229 | 법인←개인 | 2026.11.18 |
| 12 | 마포구 노고산동 | 제1종근린생활 | 일반상업 | 999 | 273 | 1997 | 149억 원 | 4,927 | 법인←개인 | 2026.11.03 |

### 구별
```
{"중구": {"count": 12, "amount": 73041248.0}, "종로구": {"count": 13, "amount": 12109375.0}, "영등포구": {"count": 4, "amount": 5617000.0}, "강남구": {"count": 11, "amount": 14972205.0}, "서초구": {"count": 5, "amount": 4033962.0}, "관악구": {"count": 4, "amount": 3306700.0}, "강서구": {"count": 7, "amount": 4380408.0}, "마포구": {"count": 5, "amount": 3113719.0}, "성동구": {"count": 5, "amount": 2785000.0}, "강동구": {"count": 5, "amount": 2690000.0}, "양천구": {"count": 2, "amount": 1090000.0}, "서대문구": {"count": 3, "amount": 1024982.0}, "강북구": {"count": 2, "amount": 1022800.0}, "성북구": {"count": 8, "amount": 2212564.0}, "노원구": {"count": 4, "amount": 1222670.0}, "송파구": {"count": 4, "amount": 1800000.0}, "광진구": {"count": 2, "amount": 694000.0}, "용산구": {"count": 3, "amount": 550000.0}, "은평구": {"count": 3, "amount": 495000.0}, "중랑구": {"count": 1, "amount": 250000.0}, "동대문구": {"count": 7, "amount": 1010000.0}, "구로구": {"count": 4, "amount": 454029.0}, "동작구": {"count": 1, "amount": 116657.0}, "도봉구": {"count": 2, "amount": 82000.0}}
```
### 용도별
```
{"제2종근린생활": {"count": 61, "amount": 98078884.0}, "숙박": {"count": 3, "amount": 9672000.0}, "업무": {"count": 3, "amount": 7308000.0}, "제1종근린생활": {"count": 39, "amount": 18217935.0}, "교육연구": {"count": 2, "amount": 1730000.0}, "기타": {"count": 8, "amount": 3064000.0}, "판매": {"count": 1, "amount": 3500.0}}
```
## 금리·환율 — 출처: 한국은행 ECOS (은행 대출금리는 월 단위)
| 지표 | 값 | 직전 | 기준일 |
|---|---|---|---|
| 한국은행 기준금리 | 3.25% | 3.25 | 20261205 |
| 국고채 3년 | 3.704% | 3.741 | 20261207 |
| 국고채 10년 | 3.878% | 3.929 | 20261207 |
| 회사채 3년 (AA-) | 4.379% | 4.405 | 20261207 |
| CD 91일 | 3.41% | 3.41 | 20261207 |
| 원/달러 환율 | 1317.3원 | 1321.0 | 20261207 |
| 은행 기업대출 금리 | 4.55% | 4.49 | 202610 |
| 은행 중소기업대출 금리 | 4.65% | 4.63 | 202610 |
- 기준금리 변경: 20261125 3.0% → 20261126 3.25%

## 상권별 공실률·임대료 — 출처: 한국부동산원 상업용부동산 임대동향조사, 2026년 3분기 (표본 기준 2026년3분기~)
단위: 공실률 %, 임대료 천 원/㎡(월). mid=중대형 상가, small=소규모 상가, office=오피스, idxQ=임대가격지수 전분기 대비 %, idxY=1년 전 대비 %

| 지역 | 유형 | 공실률 | 임대료 | 지수 전분기 | 지수 1년 |
|---|---|---|---|---|---|
| 서울 | mid | 9.9 | 57.12 | 0.49 | 1.99 |
| 서울 | small | 6.58 | 53.08 | 0.47 | 1.78 |
| 서울 | office | 5.38 | 29.18 | 0.3 | 2.12 |
| 서울>강남 | mid | 11.27 | 65.78 | 0.31 | 2.12 |
| 서울>강남 | small | 3.98 | 64.93 | 0.56 | 2.33 |
| 서울>강남지역 | office | 5.61 | 33.92 | 0.44 | None |
| 서울>기타 | mid | 8.84 | 49.69 | 0.63 | 1.73 |
| 서울>기타 | small | 7.54 | 45.3 | 0.43 | 1.68 |
| 서울>기타지역 | office | 6.25 | 19.32 | 0.14 | None |
| 서울>도심 | mid | 11.59 | 91.98 | 0.76 | 2.71 |
| 서울>도심 | small | 4.18 | 74.66 | 0.45 | 1.73 |
| 서울>도심지역 | office | 5.7 | 38.24 | 0.34 | None |
| 서울>여의도지역 | office | 1.19 | 26.54 | 0.58 | None |
| 서울>영등포신촌 | mid | 9.51 | 49.3 | 0.26 | 2.3 |
| 서울>영등포신촌 | small | 8.06 | 48.87 | 0.62 | 2.34 |
| 서울>주요지역 | office | 4.89 | 34.46 | 0.47 | None |
| 서울>강남>강남대로 | mid | 6.4 | 130.58 | 0.98 | 3.55 |
| 서울>강남>강남대로 | small | 0 | 86.09 | 0.65 | 2.3 |
| 서울>강남>교대역 | mid | 4.27 | 35.99 | 0.23 | 1.65 |
| 서울>강남>교대역 | small | 0.49 | 46.86 | 0.9 | 2.76 |
| 서울>강남>남부터미널 | mid | 10.24 | 38.16 | 0.55 | 2.16 |
| 서울>강남>남부터미널 | small | 4.92 | 44.32 | 0.07 | 4.48 |
| 서울>강남>논현역 | mid | 16.6 | 55.12 | 0.27 | 1.71 |
| 서울>강남>논현역 | small | 0 | 70.66 | 0.37 | 1.25 |
| 서울>강남>도산대로 | mid | 17.4 | 56.49 | 0.24 | 0.88 |
| 서울>강남>도산대로 | small | 0 | 56.2 | 0.62 | 0.68 |
| 서울>강남>방배역/내방역 | mid | 10.28 | 44.09 | 0.13 | 1.86 |
| 서울>강남>서래마을 | mid | 9.05 | 46.76 | 0.49 | 1.95 |
| 서울>강남>신사역 | mid | 17.64 | 94.15 | 0.07 | 0.49 |
| 서울>강남>신사역 | small | 12.37 | 75.53 | 1.2 | 3.08 |
| 서울>강남>압구정 | mid | 4.87 | 57.16 | -0.47 | 2.56 |
| 서울>강남>압구정 | small | 0 | 61.93 | 0.0 | 3.38 |
| 서울>강남>양재말죽거리 | mid | 7.77 | 43.13 | -0.05 | 1.25 |
| 서울>강남>양재역 | mid | 14.1 | 42.93 | -0.06 | 1.33 |
| 서울>강남>청담 | mid | 26.4 | 65.85 | 0.54 | 4.84 |
| 서울>강남>청담 | small | 11.07 | 69.17 | 0.44 | 2.5 |
| 서울>강남>테헤란로 | mid | 8.87 | 52.77 | 0.59 | 2.05 |
| 서울>강남>테헤란로 | small | 1.03 | 73.34 | 0.51 | 1.21 |
| 서울>강남>학동/강남구청역 | mid | 10.19 | 54.71 | 0.32 | 2.07 |
| 서울>강남지역>강남기타 | office | 7.36 | 26.45 | 0.7 | None |
| 서울>강남지역>논현/도산대로 | office | 9.28 | 25.56 | 0.18 | None |
| 서울>강남지역>테헤란로 | office | 3.9 | 38.17 | 0.41 | None |
| 서울>기타>가락시장 | mid | 9.81 | 38.76 | -0.18 | 0.41 |
| 서울>기타>가락시장 | small | 2.73 | 31.56 | -0.28 | 0.31 |
| 서울>기타>건대입구 | mid | 9.07 | 65.24 | 0.1 | -0.13 |
| 서울>기타>건대입구 | small | 11.2 | 51.39 | -0.12 | -0.12 |
| 서울>기타>경희대 | mid | 4.56 | 48.12 | -0.14 | -0.23 |
| 서울>기타>경희대 | small | 4.27 | 50.35 | -0.03 | -0.04 |
| 서울>기타>구로디지털단지역 | mid | 5.28 | 47.48 | -0.05 | 0.27 |
| 서울>기타>구의역 | mid | 6.79 | 39.53 | 0.2 | 0.69 |
| 서울>기타>군자 | mid | 9.5 | 40.14 | 0.16 | 0.54 |
| 서울>기타>군자 | small | 6.84 | 36.67 | 0.23 | 0.64 |
| 서울>기타>까치산역 | mid | 12.38 | 56.16 | 0.21 | 0.55 |
| 서울>기타>까치산역 | small | 3.83 | 31.85 | 0.01 | -0.11 |
| 서울>기타>낙성대 | mid | 1.06 | 46.98 | -0.33 | 0.51 |
| 서울>기타>노량진 | mid | 8.24 | 46.56 | 0.3 | 1.11 |
| 서울>기타>노량진 | small | 1.74 | 30.54 | 0.23 | 1.05 |
| 서울>기타>독산/시흥 | mid | 15.74 | 30.42 | 0.32 | 1.51 |
| 서울>기타>독산/시흥 | small | 20.85 | 31.83 | 0.22 | 1.68 |
| 서울>기타>뚝섬 | mid | 4.37 | 72.21 | 10.43 | 18.84 |
| 서울>기타>뚝섬 | small | 6.88 | 67.38 | 3.69 | 10.15 |
| 서울>기타>목동 | mid | 10.0 | 36.54 | 0.05 | 0.29 |
| 서울>기타>목동 | small | 1.58 | 41.95 | 0.24 | 0.39 |
| 서울>기타>미아사거리 | mid | 8.65 | 39.33 | 0.33 | 0.92 |
| 서울>기타>미아사거리 | small | 9.03 | 40.76 | 0.67 | 1.48 |
| 서울>기타>불광역 | mid | 13.44 | 48.15 | -0.04 | 0.91 |
| 서울>기타>불광역 | small | 7.13 | 37.9 | -0.25 | -0.11 |
| 서울>기타>사당 | mid | 9.93 | 65.34 | 0.34 | 1.46 |
| 서울>기타>사당 | small | 3.4 | 48.25 | 0.39 | 1.29 |
| 서울>기타>상계역 | mid | 6.6 | 30.21 | 0.1 | 0.34 |
| 서울>기타>상계역 | small | 0 | 24.43 | 0.11 | 0.42 |
| 서울>기타>상봉역 | mid | 8.63 | 39.47 | 0.1 | 0.16 |
| 서울>기타>상봉역 | small | 0 | 45.9 | 0.1 | 1.2 |
| 서울>기타>서울대입구역 | mid | 4.7 | 80.73 | 0.2 | 1.14 |
| 서울>기타>서울대입구역 | small | 5.06 | 69.01 | 0.29 | 0.91 |
| 서울>기타>성신여대 | mid | 10.51 | 53.12 | -0.3 | -0.06 |
| 서울>기타>성신여대 | small | 0 | 58.39 | -0.09 | 0.17 |
| 서울>기타>수유 | mid | 8.34 | 51.89 | -0.07 | -0.27 |
| 서울>기타>수유 | small | 14.25 | 39.57 | -0.11 | -0.32 |
| 서울>기타>숙명여대 | mid | 1.58 | 35.97 | -0.07 | 0.89 |
| 서울>기타>숙명여대 | small | 8.05 | 45.06 | 0.13 | 1.3 |
| 서울>기타>신림역 | mid | 7.48 | 65.48 | -0.28 | 0.59 |
| 서울>기타>신림역 | small | 2.7 | 67.51 | -0.58 | -0.69 |
| 서울>기타>쌍문역 | mid | 15.28 | 46.53 | -0.06 | -0.32 |
| 서울>기타>약수역 | mid | 4.71 | 43.87 | 0.49 | 0.92 |
| 서울>기타>약수역 | small | 7.99 | 75.41 | 0.46 | 1.51 |
| 서울>기타>연신내 | mid | 12.6 | 49.8 | 0.11 | 0.45 |
| 서울>기타>연신내 | small | 2.96 | 44.88 | 0.09 | 0.79 |
| 서울>기타>오류동역 | mid | 1.47 | 45.0 | -0.06 | 0.15 |
| 서울>기타>오류동역 | small | 17.4 | 55.65 | -0.09 | 0.34 |
| 서울>기타>왕십리 | mid | 1.8 | 46.43 | 0.32 | 0.88 |
| 서울>기타>왕십리 | small | 0 | 44.03 | 0.27 | 0.7 |
| 서울>기타>용산역 | mid | 14.15 | 38.33 | 0.78 | 3.39 |
| 서울>기타>용산역 | small | 19.66 | 40.62 | 0.74 | 3.26 |
| 서울>기타>이태원 | mid | 14.6 | 60.16 | 0.3 | 3.57 |
| 서울>기타>이태원 | small | 3.85 | 69.3 | 0.19 | 2.66 |
| 서울>기타>잠실/송파 | mid | 16.05 | 51.2 | 0.36 | 1.64 |
| 서울>기타>잠실/송파 | small | 6.57 | 36.18 | 0.55 | 1.49 |
| 서울>기타>잠실새내역 | mid | 5.44 | 38.63 | 0.31 | 1.24 |
| 서울>기타>잠실새내역 | small | 19.08 | 34.45 | 0.31 | 1.02 |
| 서울>기타>장안동 | mid | 11.52 | 37.13 | 0.07 | 0.03 |
| 서울>기타>장안동 | small | 12.6 | 34.47 | -0.01 | -0.12 |
| 서울>기타>천호 | mid | 9.49 | 47.71 | 0.31 | 1.3 |
| 서울>기타>천호 | small | 6.28 | 57.85 | 0.47 | 2.3 |
| 서울>기타>청량리 | mid | 9.78 | 45.98 | 0.06 | 0.3 |
| 서울>기타>청량리 | small | 7.88 | 40.69 | 0.17 | 0.23 |
| 서울>기타>혜화동 | mid | 3.29 | 68.19 | -0.14 | 0.4 |
| 서울>기타>혜화동 | small | 2.13 | 59.88 | -0.26 | 0.15 |
| 서울>기타>화곡 | mid | 15.15 | 35.53 | 0.19 | 0.25 |
| 서울>기타>화곡 | small | 7.45 | 30.16 | 0.06 | 0.17 |
| 서울>기타지역>공덕역 | office | 1.21 | 20.09 | 0.16 | None |
| 서울>기타지역>교대 | office | 7.88 | 23.0 | 0.1 | None |
| 서울>기타지역>기타 | office | 6.32 | 19.41 | 0.11 | None |
| 서울>기타지역>발산/염창 | office | 12.35 | 10.26 | 0.5 | None |
| 서울>기타지역>성수 | office | 4.25 | 27.15 | 1.0 | None |
| 서울>기타지역>영등포/당산 | office | 4.74 | 17.12 | 0.05 | None |
| 서울>기타지역>장안동 | office | 13.76 | 13.15 | -0.07 | None |
| 서울>도심>광화문 | mid | 7.62 | 87.43 | 0.1 | 2.3 |
| 서울>도심>광화문 | small | 0.94 | 92.51 | 0.08 | 1.25 |
| 서울>도심>남대문 | mid | 18.99 | 91.83 | 0.41 | 2.95 |
| 서울>도심>남대문 | small | 6.06 | 77.76 | 0.44 | 2.71 |
| 서울>도심>동대문 | mid | 17.39 | 49.86 | 0.47 | 0.51 |
| 서울>도심>동대문 | small | 10.94 | 52.99 | 0.3 | -0.16 |
| 서울>도심>명동 | mid | 5.28 | 232.22 | 4.54 | 12.41 |
| 서울>도심>명동 | small | 5.29 | 158.94 | 4.43 | 12.34 |
| 서울>도심>방산시장 | mid | 32.39 | 50.38 | -0.61 | -0.63 |
| 서울>도심>방산시장 | small | 12.21 | 71.17 | -0.03 | -0.09 |
| 서울>도심>북촌 | mid | 1.95 | 63.49 | 0.76 | 3.67 |
| 서울>도심>북촌 | small | 0 | 101.07 | 0.17 | 3.02 |
| 서울>도심>서촌 | mid | 6.4 | 55.12 | 0.79 | 3.6 |
| 서울>도심>서촌 | small | 4.03 | 45.56 | 0.97 | 3.69 |
| 서울>도심>시청 | mid | 11.72 | 68.59 | 0.5 | 1.82 |
| 서울>도심>시청 | small | 0.88 | 97.38 | 0.29 | 1.61 |
| 서울>도심>을지로 | mid | 20.27 | 65.98 | 0.39 | 1.65 |
| 서울>도심>을지로 | small | 2.59 | 68.98 | 0.32 | 1.48 |
| 서울>도심>종로 | mid | 8.2 | 82.27 | 0.57 | 3.33 |
| 서울>도심>종로 | small | 0.34 | 71.99 | 0.33 | 2.77 |
| 서울>도심>충무로 | mid | 3.05 | 49.01 | 0.56 | 1.13 |
| 서울>도심>충무로 | small | 1.02 | 51.94 | 0.39 | 0.75 |
| 서울>도심지역>광화문 | office | 2.5 | 42.44 | 0.31 | None |
| 서울>도심지역>도심기타 | office | 11.55 | 22.54 | 0.42 | None |
| 서울>도심지역>시청/서울역 | office | 6.79 | 39.64 | 0.33 | None |
| 서울>도심지역>을지로 | office | 5.0 | 38.76 | 0.34 | None |
| 서울>여의도지역>여의도 | office | 1.19 | 26.54 | 0.58 | None |
| 서울>영등포신촌>공덕역 | mid | 3.07 | 40.87 | 0.48 | 2.4 |
| 서울>영등포신촌>공덕역 | small | 6.5 | 60.07 | 0.39 | 1.27 |
| 서울>영등포신촌>당산역 | mid | 7.92 | 32.96 | 0.32 | 2.45 |
| 서울>영등포신촌>당산역 | small | 0 | 41.96 | 0.34 | 2.93 |
| 서울>영등포신촌>동교/연남 | mid | 5.61 | 47.81 | 0.2 | 2.05 |
| 서울>영등포신촌>동교/연남 | small | 2.98 | 56.77 | 0.35 | 2.37 |
| 서울>영등포신촌>망원역 | mid | 1.25 | 35.33 | 0.03 | 1.27 |
| 서울>영등포신촌>망원역 | small | 2.27 | 41.44 | 0.31 | 1.65 |
| 서울>영등포신촌>신촌/이대 | mid | 12.33 | 57.76 | -0.34 | -0.06 |
| 서울>영등포신촌>신촌/이대 | small | 22.35 | 40.62 | -0.44 | -0.56 |
| 서울>영등포신촌>영등포역 | mid | 17.45 | 44.12 | 0.24 | 1.87 |
| 서울>영등포신촌>영등포역 | small | 6.61 | 38.63 | 0.23 | 1.44 |
| 서울>영등포신촌>홍대/합정 | mid | 8.39 | 71.52 | 0.7 | 4.42 |
| 서울>영등포신촌>홍대/합정 | small | 12.62 | 65.0 | 2.19 | 5.47 |

## 최근 뉴스 제목 (원문 링크만, 본문 인용 금지)
- 2026-12-08 매일경제: 물류센터 침체 끝? … 코람코 1조 베팅 — https://www.mk.co.kr/news/realestate/12227959
- 2026-12-07 한국경제: 서장훈 '잭팟' 터지나…28억에 산 빌딩, 얼마에 내놨길래 [집코노미-핫!부동산] — https://www.hankyung.com/article/2026120748207
- 2026-12-08 뉴시스: 정지선 셰프, 113억 빌딩 매입…숨겨진 '신의 한 수' — https://news.google.com/rss/articles/CBMiYEFVX3lxTE01SDJEWlJSY3h6Ykp3OS1mTW9IMC1yVnRtR1FoWlVIQkxaZmZiMGlOTlNwV2pIcUt0M0c0WUZXWGZibGsycTVQLS0zMnI1OEFHOTJ3aDVqcXN5VUp1RjlXZNIBeEFVX3lxTE1uaUNfbnJPR0dDUDFWdnFHUDBnS2NKR1paSW0xdTZoYlhsYnhoWk5pSm4wLTRWYTNXdE9jTG9iYnNqbFZRMy1YYkN1ODhXY0VPanJGMmlmTFdULWh4Y3FQdUtOeWJ6MVZkTFVsV3l2MWpvbVBYU2VQcw?oc=5
- 2026-12-07 매일경제: 코람코, 2600억원 규모 롯데 덕평 물류센터 인수 — https://www.mk.co.kr/news/realestate/12227705
- 2026-12-07 딜북뉴스: 2027년 상업용 부동산 시장을 움직일 5가지 산업 — https://news.google.com/rss/articles/CBMilAFBVV95cUxNN1ZleFBLWUxwcXpKdkNoNnlCaS1OQ2hUOW5OZFBFYkNZdVFlQUgzYlRjb0lpZUZsQktoZ0FiVndnUi1FbzgyYV9Kd3NwTWZnNjl3Z0lrZlB4OG95dXEyb0UzZ0t6UWYyVUlRVnJUVFVNV2JJTmtoT1lRY3IyWmdIb3d0Z2NEN1lYYlhjSUJyR1R3dDhJ?oc=5
- 2026-12-07 매일경제: “큰손들 뭉칫돈 몰렸다”…서울 오피스 한 달 새 2.3조 거래 — https://www.mk.co.kr/news/realestate/12227507
- 2026-12-07 중부일보: [우리동네 부동산] 지하철역 코앞인데 공실에 허우적… 초역세권 상가의 역설 — https://news.google.com/rss/articles/CBMib0FVX3lxTFBaRURua0ZnSEVfcm9zbWg5SG9ialhfRWQ3QjlQeUZuNHVfemU1TVNBY3I0cE5zN2dfYmhJNmtVTDNyZkFmSUFSeHRMZk90d0NVMGdQUXZ0Z29ocU90T1JFbFZmZmYzbXVrOG5ZNzN2aw?oc=5
- 2026-12-07 시사매거진: [천살의 부동산 칼럼] 감정가 반토막 난 상가 경매 시장, 위기인가 기회인가… 기준금리 3.25% 시대의 상업용 부동산 생존 해법 — https://news.google.com/rss/articles/CBMiYkFVX3lxTE5QTGVoYlNYUUs3UUJzN2JsbTUxS3N1TGVTemt2S1ZRR2MwNV9DYjNOeE84eWpKWEgyWFdhbUtnNnFCNXoyUE1Wdi0tcEppSy11NlRiZ3daMWpjUjk5c2xMVUt3?oc=5
- 2026-12-07 살구뉴스: "세금 떼고도 280억 차익 예상"...서장훈, 450억 빌딩 매각 추진에 관심 쏠린 이유 — https://news.google.com/rss/articles/CBMicEFVX3lxTFBQSEJ0UjdnaEhkRi1zNXBENExfSDdPT3Z5VjNmMlAzY1BuWUdBX1pQUVlvUTBwUF82STRUS3VIMEZwMDB3M2FIUGZrMlNObGxyUHA4ZUpGSG1ieUtieDhsWU9lNU5aUnd6SHZiRnNsVWPSAXBBVV95cUxQUEhCdFI3Z2hIZEYtczVwRDRMX0g3T092eVYzZjJQM2NQbllHQV9aUFFZb1EwcFBfNkk0VEt1SDBGcDAwdzNhSFBmazJTTmxsclBwOGVKRkhtYnlLYng4bFlPZTVOWlJ3ekh2YkZzbFVj?oc=5
- 2026-12-07 매일경제: [12/7, 매경부동산 추천매물] 강남대로 더블역세권 메디컬빌딩 95억 등 — https://www.mk.co.kr/news/realestate/12227369
- 2026-12-07 파이낸셜뉴스: "28억→450억"...서장훈, IMF때 낙찰 받은 '양재동 빌딩' 팔리면 순수익만 280억? — https://www.fnnews.com/news/202612071400240685
- 2026-12-07 와이드경제: "원가 62억 건물도 52억에 급매"…오프라인 침체 속 '묻지마 월세 상가' 투자 주의보 — https://news.google.com/rss/articles/CBMibEFVX3lxTE5MQ2Zzb09GeTZSZlNpSkgzUXh0eDdGOFhsQVhDbWc2RFB5M2puNGJWdEE5RVZDTzdVZl9pX2hJZE00MVNvLU1GVVlVaWl0akxNWGlZZlRVOFJXVEs0cmhtdWtKZTZ0WDI0NmZXaQ?oc=5
- 2026-12-07 매일건설신문: 철도공단 수도권본부·GTX본부 사업단, 패스트파이브 빌딩으로 임시 사옥 이전 — https://news.google.com/rss/articles/CBMiQ0FVX3lxTE5OMjlYS3N1THNjQmNYVkk2bUc2djdEQmZGZHktdGs5ZVo0NkhqQmh4VGJNZ0dqWmhIT0xmNzA0dG1MRUE?oc=5
- 2026-12-07 한국경제: 꼬마빌딩 빈 층 50평…그냥 임대할까, 고시원·호스텔로 바꿀까 — https://news.google.com/rss/articles/CBMiWkFVX3lxTFBFV1VXcUdUdUlDdEppclNVY01wUUVFNzktOHprTUs3dXh1U09BbFVxUjFsVWk0VGFNUDU0bHVfUHhyY0laMVU3YVFqN3JlY3haSE81eExKWXphUQ?oc=5
- 2026-12-07 연합뉴스: 코트라, 내년도 해외공동물류센터 참여기업 20일까지 모집 — https://www.yna.co.kr/view/AKR20261207021100003
- 2026-12-07 사람의 풍경: 뉴마크, 2027년 한국 오피스 투자 전망 및 2026 결산 보고서 발간 — https://news.google.com/rss/articles/CBMiZkFVX3lxTE1FS3ZxN2NUUFZPNXFMODdnNW5uUUo5al90ZTVoX1RFb25yR3kwb0d1VDlGX1BPcDVMYWZTOFFPYm1ablhHcTRxT0NzaC1QbTlEaV9lXzNCVVhlRFhGeHlUTGJFME1iUQ?oc=5
- 2026-12-07 한국경제: 2027년 꼬마빌딩 투자…가격보다 먼저 챙겨야 할 네 가지 날짜 — https://news.google.com/rss/articles/CBMiWkFVX3lxTFBDelpXLWNOalBvTlVjSEZPaGlsRS1SVFpYTTEteDQ0N0thM3FtdHdWNWRKNEcyTlpxUXNYSHJ6YnJtMjN1ZkdyeTdvbFJDTldtT29VWW50Ujh5dw?oc=5
- 2026-12-07 월요신문: [부동산 먼데이 시그널] 한남3구역 착공·서울 청약은 소형에...광화문 오피스 1조원대 매각 — https://news.google.com/rss/articles/CBMiakFVX3lxTE53cDJCMHhfY2xTR0U0ZDZzeGRqSnI5ZDQ5LUEzU2pfOVJrTUVqM1h2REtqUGJ1QTk4ZDB1aGVZb19zN3RPSUJndUVTaUQyNFVzdnR6WnpaRjJDQ2lkN2ZJb29OVl9rdWRkdlE?oc=5
- 2026-12-07 머니투데이: "1살 아이 얼굴에 주먹질" 쇼핑몰서 찍힌 남성...표정에 '소름'[영상] — https://www.mt.co.kr/world/2026/12/07/2026120709570674964
- 2026-12-07 머니투데이: 폴라리스오피스 "AI 해킹 시대 '기업 문서 보안' 수요 증가" — https://www.mt.co.kr/stock/2026/12/07/2026120709404913905
- 2026-12-07 https://www.thedailyeconomy.kr/: 상가 투자 경고등…임대료 수익보다 공실 리스크가 더 무섭다 — https://news.google.com/rss/articles/CBMicEFVX3lxTE9FNy04dE9DRTZ0OUNLNldoMW1fZTdoNk92ZXFwTDVYemx3c0hpbFctbEJ2a0lOdWgzMXU0YXE1aGxJaHRlWmx0eFJmcDlaZUM4d19FU3FhNUhSU2Uyam5YZTNqV21VU3RfQjBKZUNuNTQ?oc=5
- 2026-12-07 아시아경제: "상가? 절대 하지 마십시오"…은퇴 후 꿈꾸는 이들에게 세무사가 한 말 — https://news.google.com/rss/articles/CBMiYEFVX3lxTE1pZHdSaEI3OWg3VVBYNnhseTNDeFdUUWF5Z3hMNnhMc2drcGU5N2FKVDF1SmgxUWdBY2lYU25USWlLOUliLURQM1FaOC1YTzdHZTlEdEVEUGJfLXQ2Ry1Lbw?oc=5
- 2026-12-07 Dosya Haber: 강남·송파·성수 등 수도권 핵심 상업용 빌딩·토지 급매물 주목 — https://news.google.com/rss/articles/CBMiZEFVX3lxTFAwNWdwa0VhelVib1VSaHNmSEpVclh4dXlGQ1VraWY4V2Jhc3hiOUQ0djJHTXF4alZpbzBNU3VWU3pUa3ZwNmJmSmxMUmphWHd6aDJBcVRzcjY2STQ2S296NG9NMWw?oc=5
- 2026-12-07 뉴시스: "73억 건물이 두 달 만에 52억"…월세 보고 상가 투자했다 '난감' — https://news.google.com/rss/articles/CBMiYEFVX3lxTE1nbUd1T0lTX3luZ3ZjSUZETnVsalUyMlNFdEt4THNHb0RJaWIzQ3BKTXdkcVE3bEFnZ3E0MV9wSmpoNl8tWE9WYW1TdU9hLU5vM1p2NXV6QXdncTIyZ3YtM9IBeEFVX3lxTFB4MUxpRjFGeGhZMC1xSl9vMlNybmJuOVpadi05a2hBYWtkbmZnYklEdWd3OGlJb1lhWmJsZHBEdWNPN08tdjF3NEpyWlQ4aTNlSmo3dy1VY1phNUVYRzA5UjNaNVp5c0NuaXVsb0FWaFF0SFlkdm9wWA?oc=5
- 2026-12-07 IndexBox: 일산화탄소 센서 시장 2035년 전망: 스마트 빌딩 통합이 성장 견인 - 뉴스 및 통계 — https://news.google.com/rss/articles/CBMizwFBVV95cUxOZ2gzU2ZrX1I5UndXZld2dURjN2tWSVFvRUFMSG9DcHRxa2RuZXIzS1pTNXU4aTltQWhSVDFPWEh6WUN4Q09nWmd3bmREUFRBNjdkS1dsS3NRUWNtNzV2QU9QTktVajRZd29zcHdiaFBWSXQwSkRTTTJvck1RTWEyZWtHZ2tmdm8zaTJKR09BMnRfbUlOeUlFQmlXM2xoT2ZmT2xDLTNKQzkxZjVoYUNVaVB1cVFIVzlqQy1ITm00eExHZlBMY2xaeVk5MzdkNEE?oc=5