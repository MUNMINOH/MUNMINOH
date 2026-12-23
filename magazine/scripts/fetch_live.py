#!/usr/bin/env python3
"""CADENCE (빌딩러너) 실시간 지표 수집기.

공개 API에서 시장 지표를 받아 magazine/data/live.json 으로 저장합니다.
표준 라이브러리만 사용하므로 별도 설치가 필요 없습니다.

  python magazine/scripts/fetch_live.py

환경 변수 (모두 선택)
  ECOS_API_KEY    한국은행 ECOS 인증키. 없으면 공개 샘플키(sample)로 최근 값만 받습니다.
  DATA_GO_KR_KEY  공공데이터포털 서비스키 (국토교통부 상업업무용 부동산 매매 신고 자료).
                  없으면 서울 빌딩 실거래 수집을 건너뜁니다.
  REB_KEY         한국부동산원 R-ONE Open API 인증키 (상업용부동산 임대동향조사: 상권별 공실률·임대료·임대가격지수).
                  없으면 지난 값을 유지합니다.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

KST = dt.timezone(dt.timedelta(hours=9))
OUT = Path(__file__).resolve().parent.parent / "data" / "live.json"
UA = "Mozilla/5.0 (compatible; buildingrunner-bot/1.0)"
PUBLISHED_URL = "https://cadence.bldgrunner.com/data/live.json"

# ---------------------------------------------------------------- 공통
START = time.time()
BUDGET_DEALS = 6 * 60      # 실거래 예전 달 채우기는 시작 후 6분까지만
BUDGET_TOTAL = 11 * 60     # 그 뒤 선택 작업(뉴스 검색 일부, 이미지)은 건너뜀


def elapsed() -> float:
    return time.time() - START


def get(url: str, timeout: int = 15) -> bytes:
    last = None
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # 네트워크 오류는 두 번 더 시도
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise last  # type: ignore[misc]


def log(msg: str) -> None:
    print(msg, file=sys.stderr)


# ---------------------------------------------------------------- 한국은행 ECOS
ECOS_KEY = os.environ.get("ECOS_API_KEY") or "sample"
ECOS_SERIES = [
    # id, 표시 이름, 통계표, 주기, 항목코드, 단위
    ("base",  "한국은행 기준금리",   "722Y001", "D", "0101000",   "%"),
    ("ktb3",  "국고채 3년",          "817Y002", "D", "010200000", "%"),
    ("ktb10", "국고채 10년",         "817Y002", "D", "010210000", "%"),
    ("corp",  "회사채 3년 (AA-)",    "817Y002", "D", "010300000", "%"),
    ("cd91",  "CD 91일",             "817Y002", "D", "010502000", "%"),
    ("usd",   "원/달러 환율",        "731Y001", "D", "0000001",   "원"),
    ("loan_corp", "은행 기업대출 금리",    "121Y006", "M", "BECBLA02",   "%"),
    ("loan_sme",  "은행 중소기업대출 금리", "121Y006", "M", "BECBLA0202", "%"),
]


def ecos_rows(stat: str, cycle: str, item: str, start: str, end: str, a: int, b: int):
    url = (f"https://ecos.bok.or.kr/api/StatisticSearch/{ECOS_KEY}/json/kr/{a}/{b}/"
           f"{stat}/{cycle}/{start}/{end}/{item}")
    d = json.loads(get(url))
    body = d.get("StatisticSearch")
    if not body:
        raise RuntimeError(d.get("RESULT", d))
    return body["list_total_count"], body.get("row", [])


def fetch_ecos(today: dt.date) -> dict:
    out = {}
    for sid, name, stat, cycle, item, unit in ECOS_SERIES:
        if cycle == "M":  # 월별 통계: 최근 2년
            start, end = (today - dt.timedelta(days=730)).strftime("%Y%m"), today.strftime("%Y%m")
        else:
            start, end = (today - dt.timedelta(days=75)).strftime("%Y%m%d"), today.strftime("%Y%m%d")
        try:
            total, _ = ecos_rows(stat, cycle, item, start, end, 1, 1)
            # 샘플키는 한 번에 10행까지만 주므로 끝에서부터 여러 번 나눠 받는다
            rows = []
            hi = total
            while hi > 0 and len(rows) < 40:
                lo = max(1, hi - 9)
                _, part = ecos_rows(stat, cycle, item, start, end, lo, hi)
                rows = part + rows
                hi = lo - 1
            pts = [[r["TIME"], float(r["DATA_VALUE"])] for r in rows if r.get("DATA_VALUE") not in (None, "")]
            if not pts:
                continue
            out[sid] = {
                "name": name, "unit": unit, "source": "한국은행 ECOS",
                "date": pts[-1][0], "value": pts[-1][1],
                "prev": pts[-2][1] if len(pts) > 1 else None,
                "series": pts[-30:],
            }
            log(f"ECOS {name}: {pts[-1]}")
        except Exception as e:
            log(f"ECOS {name} 실패: {e}")
    return out


# ---------------------------------------------------------------- 국토부 상업업무용 실거래 (서울)
SEOUL_GU = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구", "11215": "광진구",
    "11230": "동대문구", "11260": "중랑구", "11290": "성북구", "11305": "강북구", "11320": "도봉구",
    "11350": "노원구", "11380": "은평구", "11410": "서대문구", "11440": "마포구", "11470": "양천구",
    "11500": "강서구", "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구", "11740": "강동구",
}
# 응답 필드명이 영문(신규)과 한글(구버전) 두 가지라 둘 다 받는다
FIELD = {
    "amount": ["dealAmount", "거래금액"], "year": ["dealYear", "년"], "month": ["dealMonth", "월"],
    "day": ["dealDay", "일"], "dong": ["umdNm", "법정동"], "use": ["buildingUse", "건물주용도"],
    "btype": ["buildingType", "유형"], "bar": ["buildingAr", "건물면적"], "par": ["plottageAr", "대지면적"],
    "built": ["buildYear", "건축년도"], "floor": ["floor", "층"], "zone": ["landUse", "용도지역"],
    "buyer": ["buyerGbn", "매수자"], "seller": ["slerGbn", "매도자"], "cancel": ["cdealType", "해제여부"],
    "share": ["shareDealingType", "지분구분"],
}


def pick(item: dict, key: str) -> str:
    for k in FIELD[key]:
        v = item.get(k)
        if v not in (None, ""):
            return v.strip()
    return ""


def num(s: str) -> float:
    try:
        return float(s.replace(",", "").strip())
    except Exception:
        return 0.0


def _fetch_month(key: str, ymd: str):
    """한 달치 서울 25개 구 상업업무용 매매 신고 (거래 목록, 실패한 구 이름들, 뺀 지분 거래 수)."""
    rows, failed, shares, streak = [], set(), 0, 0
    todo = [(c, g, True) for c, g in SEOUL_GU.items()]
    for code, gu, again in todo:
        q = urllib.parse.urlencode({"serviceKey": key, "LAWD_CD": code, "DEAL_YMD": ymd, "numOfRows": 1000, "pageNo": 1}, safe="%")
        url = f"https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade?{q}"
        try:
            root = ET.fromstring(get(url, timeout=10))
            code_el = root.find(".//resultCode")
            if root.tag == "OpenAPI_ServiceResponse" or root.findtext(".//errMsg") or code_el is None:
                # 공공데이터포털 게이트웨이 오류(HTTP_ERROR 등). '거래 0건'으로 보면 쌓아 둔 달이 지워지므로 실패로 센다
                raise RuntimeError(f"API 오류 응답: {root.findtext('.//errMsg') or root.findtext('.//returnAuthMsg') or root.tag}")
            if code_el.text not in ("00", "000"):
                raise RuntimeError(root.findtext(".//resultMsg"))
            streak = 0
            for it in root.iter("item"):
                item = {c.tag: (c.text or "") for c in it}
                if pick(item, "cancel") == "O":
                    continue  # 해제된 거래
                if pick(item, "btype") not in ("일반", ""):
                    continue  # 집합(구분상가 호실)은 빼고 건물 단위 거래만
                if pick(item, "share") == "지분":
                    shares += 1
                    continue  # 건물 일부 지분만 판 거래는 건물값이 아니다
                amount = num(pick(item, "amount"))  # 만 원
                if amount <= 0:
                    continue
                rows.append({
                    "gu": gu, "dong": pick(item, "dong"), "use": pick(item, "use"), "zone": pick(item, "zone"),
                    "buildingArea": num(pick(item, "bar")), "landArea": num(pick(item, "par")),
                    "built": pick(item, "built"), "amount": amount, "buyer": pick(item, "buyer"), "seller": pick(item, "seller"),
                    "date": f"{pick(item, 'year')}.{pick(item, 'month').zfill(2)}.{pick(item, 'day').zfill(2)}",
                })
        except Exception as e:
            streak += again   # 다시 받는 차례는 끊긴 구만 모여 있어 세지 않는다
            if streak >= 4:   # 연달아 끊기면 서버 장애. 구마다 기다리면 작업 시간 제한에 걸려 배포까지 멈춘다
                log(f"실거래 {ymd}: 서버 응답 없음({e}) → 이번 수집은 그만두고 지난 자료 유지")
                return [], set(SEOUL_GU.values()), 0
            if again:
                todo.append((code, gu, False))   # 잠깐 끊긴 경우가 많아 맨 뒤에서 한 번 더
                continue
            failed.add(gu)
            log(f"실거래 {gu} {ymd} 실패: {e}")
        time.sleep(0.12)
    log(f"실거래 {ymd}: 건물 단위 {len(rows)}건, 지분 거래 {shares}건 제외 (실패 구 {len(failed)}곳)")
    return rows, failed, shares


def _months_back(today: dt.date, n: int) -> list:
    out, d = [], today.replace(day=1)
    for _ in range(n):
        out.append(d.strftime("%Y%m"))
        d = (d - dt.timedelta(days=1)).replace(day=1)
    return out


def _deal_key(r: dict) -> tuple:
    return (r["gu"], r["dong"], r["date"], r["amount"], r.get("landArea"), r.get("buildingArea"), r.get("use"), r.get("built"))


def _mark_seen(rows: list, old: list | None, today: dt.date | None) -> list:
    """처음 공개된 날(seen)을 기록한다. 지난번에 있던 거래는 그 날짜를 이어받고,
    이번에 처음 보이는 거래는 오늘 날짜. 예전 달을 처음 채우거나(old 없음) 다시 받을 때(today 없음)는 기록하지 않는다."""
    pool = {}
    for r in old or []:
        pool.setdefault(_deal_key(r), []).append(r.get("seen", ""))
    new = 0
    for r in rows:
        prev = pool.get(_deal_key(r))
        if prev:
            r["seen"] = prev.pop()
        elif old is not None and today:
            r["seen"] = today.isoformat(); new += 1
    if old is not None:
        log(f"  새로 공개된 거래 {new}건")
    return rows


def fetch_deals(key: str, today: dt.date, cache: dict, last_ok: str = "", clean: list | None = None) -> dict | None:
    """최근 12개월치를 월별로 쌓는다. 매번 이번 달·지난달은 새로 받고(신고 기한 30일),
    비어 있거나 지분 거래를 아직 빼지 않은 예전 달(clean 에 없는 달)은 시간이 되는 만큼 다시 받는다."""
    want = _months_back(today, 12)
    months = {m: v for m, v in (cache or {}).items() if m in want}
    refresh = want[:2]
    clean = {m for m in clean or [] if m in want}
    missing = [m for m in want[2:] if not months.get(m) or m not in clean]
    refreshed = 0
    for m in refresh + missing:
        if m in missing and elapsed() > BUDGET_DEALS:
            log(f"실거래 {m}: 시간 제한으로 다음 실행에 채움")
            continue
        rows, failed, shares = _fetch_month(key, m)
        if len(failed) == len(SEOUL_GU):
            break
        old = months.get(m)
        if failed and not old:
            continue   # 견줄 지난 자료가 없는데 일부 구가 끊겼으면 다음에 통째로 받는다 (끊긴 구가 나중에 새 거래로 잡히지 않게)
        if not failed or (rows and len(failed) < 5):
            # 응답이 끊긴 구는 지난 자료를 그대로 둔다. 빼 두면 다음 실행에서 '새로 공개된 거래'로 잘못 잡힌다
            rows += [dict(r) for r in old or [] if r["gu"] in failed]
            if old and len(rows) + shares < len(old) * 0.5:
                # 응답이 갑자기 절반 아래로 줄면 API 이상으로 보고 지난 자료를 지킨다 (해제 거래로 줄어드는 건 몇 건 수준)
                log(f"실거래 {m}: 이번 {len(rows)}건 < 지난번 {len(old)}건 → 응답 이상으로 보고 지난 자료 유지")
                continue
            # 비어 있던 달을 한꺼번에 다시 채우는 경우(자료 복구)는 '새로 공개'로 표시하지 않는다
            restoring = old is not None and not old and len(rows) > 40
            months[m] = _mark_seen(rows, None if restoring else old, today if m in refresh else None)
            if not failed:
                clean.add(m)
            if m in refresh:
                refreshed += 1
    if not months:
        return None
    rows = [r for m in sorted(months, reverse=True) for r in months[m]]
    for r in rows:
        r["perPyeong"] = round(r["amount"] / (r["buildingArea"] / 3.3058)) if r.get("buildingArea") else None
    recent = [r for m in refresh for r in months.get(m, [])]
    recent.sort(key=lambda x: x["amount"], reverse=True)
    by_gu, by_use = {}, {}
    for x in recent:
        for table, k in ((by_gu, x["gu"]), (by_use, x["use"] or "기타")):
            g = table.setdefault(k, {"count": 0, "amount": 0})
            g["count"] += 1
            g["amount"] += x["amount"]
    return {
        "source": "국토교통부 상업업무용 부동산 매매 신고 자료",
        "months": refresh, "count": len(recent), "totalAmount": sum(x["amount"] for x in recent),
        "top": recent[:12], "byGu": by_gu, "byUse": by_use,
        "history": {"months": sorted(months), "noShare": sorted(clean), "rows": rows},
        # 이번 달·지난달을 모두 새로 받았으면 지금 시각, 아니면 마지막으로 성공한 시각을 유지
        "lastOk": dt.datetime.now(KST).isoformat(timespec="minutes") if refreshed == len(refresh) else last_ok,
    }, months


# ---------------------------------------------------------------- 뉴스 (제목·출처·링크만 저장)
NEWS_FEEDS = [
    # (이름, 주소, 기본 섹션) — 언론사·기관의 공개 RSS
    ("한국경제", "https://www.hankyung.com/feed/realestate", None),
    ("매일경제", "https://www.mk.co.kr/rss/50300009/", None),
    ("연합뉴스", "https://www.yna.co.kr/rss/economy.xml", None),
    ("조선비즈", "https://biz.chosun.com/arc/outboundfeeds/rss/category/real_estate/?outputType=xml", None),
    ("아시아경제", "https://www.asiae.co.kr/rss/realestate.htm", None),
    ("파이낸셜뉴스", "https://www.fnnews.com/rss/r20/fn_realnews_realestate.xml", None),
    ("머니투데이", "https://rss.mt.co.kr/mt_news.xml", None),
    ("동아일보", "https://rss.donga.com/economy.xml", None),
    ("경향신문", "https://www.khan.co.kr/rss/rssdata/economy_news.xml", None),
    ("한겨레", "https://www.hani.co.kr/rss/economy/", None),
]
# 건물주·예비 건물주 관심사 위주 (중소형 빌딩·상가·임대 시장)
NEWS_QUERIES = ["꼬마빌딩 매매", "중소형 빌딩 거래", "빌딩 매매 실거래", "상가 공실률", "상가 임대료", "건물주 임대료",
                "오피스 빌딩 매각", "서울 오피스 공실률", "상업용 부동산", "빌딩 리모델링", "상가 임대차보호법"]

# 상업용 부동산이 분명한 단어
CRE = re.compile(r"빌딩|(?<!박스)(?<!폴라리스)오피스(?!텔)|상가|상업용|물류센터|물류 센터|(?<!메)리츠|REIT|꼬마빌딩|지식산업센터|호텔 매각|호텔 인수|리테일 부동산|쇼핑몰|업무시설|근린생활|프라임 오피스|CBD|GBD|YBD")
# 사옥은 거래·이전 기사일 때만 (기업 홍보성 '사옥' 기사 제외)
SAOK = re.compile(r"사옥.*(매각|매입|인수|매물|이전|임차|입찰|팔|사들)|(매각|매입|인수|매물|이전|임차|입찰|팔|사들).*사옥")
# 빌딩 오너에게 필요 없는 기사: 해외 기업 자동 번역 기사, 코인, 지방 의회·민원
EXCLUDE_SOURCES = {"Investing.com 한국어", "Investing.com", "Simply Wall St", "데이터투자", "토큰포스트", "코인리더스",
                   "Mezha.net", "블록미디어", "코인데스크코리아", "Vietnam.vn", "더구루",
                   "IndexBox", "라디오코리아", "Korea Times Chicago", "미주조선일보", "Dosya Haber", "주달",
                   "SeattleN", "헤럴드경제 미주판", "판다랭크", "메트로세종", "영종뉴스"}
EXCLUDE_TITLE = re.compile(r"(시|구|도|군)의원|(시|도|군)의회|행정사무감사|도지사|주민들? 반대|비트코인|BTC|가상자산"
                           r"|흉기|살인|폭행|체포|검거|성추행|성폭행|마약|숨진 채|사망 사고"      # 사건·사고
                           r"|박스오피스|농구|야구|축구|콘서트|드라마|가전|콘퍼런스|컨퍼런스|세미나|목표가|연임|인사 발령"  # 연예·스포츠·행사·주가·인사
                           r"|킹타이드|관광객"
                           r"|추천매물|매물마당|토큰화|블록체인|휴머노이드|시스템에어컨|디지털 ?트윈|스마트 ?빌딩(?!.*(매각|매입|인수))|\[사진=|센서 시장|1인 쇼핑몰|임대리츠|장기전세")   # 매물 광고·제품 홍보·임대주택
# 해외 소식: 국내 지명·국내라는 말이 없으면 뺀다 (서울 건물주 중심)
FOREIGN = re.compile(r"호주|선양|베트남|중국|도쿄|일본|日|뉴욕|런던|싱가포르|홍콩|미국 |美 |유럽|독일|프랑스|와이오밍|라스베[이]?가스|에반스턴|시애틀|(?<![A-Za-z])LA(?![A-Za-z])")
DOMESTIC = re.compile(r"마포|홍대|용산|서초|송파|테헤란로|서울|국내|한국|강남|여의도|성수|종로|명동|을지로|판교|부산|인천|경기|수도권")
# 서울 밖 지역 소식: 서울·전국·수도권 비교가 없으면 뺀다 (서울 건물주 중심)
LOCAL = re.compile(r"부산|대구|대전|울산|세종(?!대로)|제주|창원|청주|천안|전주(?! ?대비)|포항|김해|평택|원주|춘천|강릉|여수|순천|목포|군산|익산|구미|경주|진주|양산|광양|당진|아산|오송|오창|충북|충남|전북|전남|경북|경남|강원|충청|나주|내포|도청|(?<![경운])영종|(?<!보)완도|시청사|군청")
NOT_LOCAL = re.compile(r"서울|전국|수도권|국내|강남|여의도|성수|종로|명동|을지로")
# 부동산과 상관없는 '빌딩·주차장' 비유 기사
OFFTOPIC = re.compile(r"출항|선박|운반선|조선소|제철소|함정|항공기")
# 데이터센터는 부동산 관점(부지·매각·개발 등)일 때만
DC_RE = r"(부지 (확보|매입|매각)|매각|매입|인수|펀드|리츠|임차)"   # 착공·준공 같은 지방 건설 소식은 뺀다
DATACENTER = re.compile(r"데이터센터.*" + DC_RE + r"|" + DC_RE + r".*데이터센터")
# 주택 기사 (상업용 단어가 없으면 뺀다)
HOUSING = re.compile(r"세입자|전세|월세|아파트|집값|주택|청약|신혼부부|빌라|분양|무주택|내집|내 집")


def is_cre(title: str) -> bool:
    if EXCLUDE_TITLE.search(title):
        return False
    if FOREIGN.search(title) and not DOMESTIC.search(title):
        return False
    if (LOCAL.search(title) and not NOT_LOCAL.search(title)) or OFFTOPIC.search(title):
        return False
    if CRE.search(title) or SAOK.search(title) or DATACENTER.search(title):
        return not (HOUSING.search(title) and not re.search(r"빌딩|오피스(?!텔)|상가|물류센터|리츠|지식산업센터|상업용", title))
    return False
SECTIONS = [  # 먼저 맞는 섹션으로 분류
    ("deal", re.compile(r"매각|매입|인수|손바뀜|팔렸|팔아|사들|우선협상|낙찰|매매|거래액|거래 ")),
    ("players", re.compile(r"리츠|REIT|운용사|자산운용|펀드|연기금|공제회|기관투자|상장|증권사")),
    ("building", re.compile(r"리모델링|재개발|재건축|준공|착공|신축|개발|용적률|설계|공사|인허가|용도 변경|용도변경")),
    ("policy", re.compile(r"정책|규제|세금|취득세|양도세|보유세|대출|금리|국토부|국토교통부|기준금리|DSR|PF|법안|개정|시행")),
]


def _text(el, tag):
    t = el.find(tag)
    return (t.text or "").strip() if t is not None and t.text else ""


def _parse_date(s: str) -> str:
    s = (s or "").strip()
    try:  # RSS 표준 형식 (GMT, +0900 등 시간대 포함)
        d = email.utils.parsedate_to_datetime(s)
        if d.tzinfo is None:
            d = d.replace(tzinfo=dt.timezone.utc)
        return d.astimezone(KST).isoformat(timespec="minutes")
    except Exception:
        pass
    for fmt in ("%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%d %H:%M:%S", "%Y.%m.%d %H:%M:%S"):
        try:
            d = dt.datetime.strptime(s, fmt)
            if d.tzinfo is None:
                d = d.replace(tzinfo=KST)
            return d.astimezone(KST).isoformat(timespec="minutes")
        except Exception:
            continue
    return ""


def _clean_title(t: str) -> str:
    t = re.sub(r"<[^>]+>", "", html.unescape(t or "")).strip()
    return re.sub(r"\s+", " ", t)


def _section(title: str, default):
    for name, rx in SECTIONS:
        if rx.search(title):
            return name
    return default or "market"


def _items(xml: bytes):
    root = ET.fromstring(xml)
    for it in root.iter("item"):
        src = it.find("source")
        yield {
            "title": _clean_title(_text(it, "title")),
            "link": _text(it, "link"),
            "date": _parse_date(_text(it, "pubDate") or _text(it, "{http://purl.org/dc/elements/1.1/}date")),
            "source": (src.text or "").strip() if src is not None and src.text else "",
        }


def fetch_news(now: dt.datetime, prev: list) -> list:
    found = []
    for name, url, default in NEWS_FEEDS:
        try:
            n = 0
            for x in _items(get(url)):
                if not x["title"] or not x["link"].startswith("http"):
                    continue
                if not is_cre(x["title"]):
                    continue  # 상업용 부동산과 관계없는 기사(아파트 등)는 뺀다
                x["source"] = name
                x["section"] = _section(x["title"], default)
                found.append(x); n += 1
            log(f"뉴스 {name}: {n}건")
        except Exception as e:
            log(f"뉴스 {name} 실패: {e}")
    for q in NEWS_QUERIES:
        if elapsed() > BUDGET_TOTAL:
            log("뉴스 검색: 시간 제한으로 나머지 건너뜀")
            break
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q + " when:14d", "hl": "ko", "gl": "KR", "ceid": "KR:ko"})
        try:
            n = 0
            for x in _items(get(url)):
                # 구글 뉴스 제목은 "제목 - 언론사" 형식 (언론사 이름의 '부산' 같은 말로 거르지 않게 먼저 뗀다)
                if x["source"] and x["title"].endswith(" - " + x["source"]):
                    x["title"] = x["title"][: -len(" - " + x["source"])].strip()
                if not x["title"] or not is_cre(x["title"]):
                    continue
                x["source"] = x["source"] or "Google 뉴스"
                x["title"] = re.sub(r"\s+By\s+\S+.*$", "", x["title"]).strip()
                x["section"] = _section(x["title"], None)
                found.append(x); n += 1
            log(f"뉴스 검색 '{q}': {n}건")
        except Exception as e:
            log(f"뉴스 검색 '{q}' 실패: {e}")

    now_iso = now.isoformat(timespec="minutes")
    for x in found:
        if not x.get("date") or x["date"] > now_iso:
            x["date"] = now_iso
    cutoff = (now - dt.timedelta(days=21)).isoformat()
    seen, out, grams = set(), [], []
    for x in sorted(found + (prev or []), key=lambda x: x.get("date") or "", reverse=True):
        key = re.sub(r"[^0-9A-Za-z가-힣]", "", x["title"])[:40]
        if not key or key in seen or (x.get("date") and x["date"] < cutoff):
            continue
        if x.get("source") in EXCLUDE_SOURCES or EXCLUDE_TITLE.search(x["title"]) \
                or not (is_cre(x["title"]) or "상업용 부동산" in (x.get("source") or "")):
            continue  # 지난 데이터에 남아 있던 것도 지금 기준으로 다시 거른다
        g = (_bigrams(x["title"]), _figures(x["title"]), _keys(x["title"]), _won(x["title"]))
        dup = next((i for i, h in enumerate(grams) if _similar(g, h)), None)
        if dup is not None:
            # 같은 사건을 여러 언론사가 쓴 기사는 하나만 남긴다.
            # 남긴 기사가 구글 뉴스 링크이고 이 기사가 언론사 원문 링크면 원문으로 바꾼다.
            if _is_gnews(out[dup]["link"]) and not _is_gnews(x["link"]):
                out[dup] = {**x, "section": out[dup].get("section") or x.get("section")}
            continue
        if any(_same_topic(g, h) for h in grams):
            continue
        seen.add(key); out.append(x); grams.append(g)
    return out[:120]


def _is_gnews(link: str) -> bool:
    return "news.google.com" in (link or "")


def _bigrams(title: str) -> set:
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", title)          # [단독], (종합) 같은 말머리 제거
    t = re.sub(r"[^0-9A-Za-z가-힣]", "", t)
    return {t[i:i + 2] for i in range(len(t) - 1)}


def _figures(title: str) -> set:
    """제목 속 % 숫자 (예: 24%, 5.7%)"""
    return set(re.findall(r"(\d+(?:\.\d+)?)\s*%", title))


def _won(title: str) -> set:
    """제목 속 억 단위 금액 중 우연히 겹치기 어려운 값 (100억 이상, 100억 단위로 떨어지지 않음)"""
    v = {int(jo or 0) * 10000 + int(x.replace(",", "")) for jo, x in re.findall(r"(?:(\d+)\s*조\s*)?(\d[\d,]*)\s*억", title)}
    return {x for x in v if x >= 100 and x % 100}


GENERIC = {"서울", "오피스", "빌딩", "상가", "공실률", "매각", "매입", "추진", "인수", "리츠", "부동산", "상업용", "시장",
           "투자", "거래", "임대료", "사옥", "편입", "자산", "확대", "역대", "최고", "만에", "이전", "신사옥", "단독", "종합",
           "공실", "임대", "매물", "개발", "건물", "빌딩을", "오피스빌딩", "국내", "올해", "내년", "분기", "기록",
           "꼬마빌딩", "물류센터", "데이터센터", "매각자문", "호텔", "개관", "착공", "조성", "규모", "목표", "프리미엄",
           "역세권", "코리아", "AI", "최고가", "완료", "선정", "우선협상", "입지", "임차인", "가치"}


def _keys(title: str) -> set:
    """고유한 단어(회사·장소 이름 등). 조사가 붙어도 같게 보도록 앞 3글자로 비교."""
    words = re.findall(r"[가-힣A-Za-z][가-힣A-Za-z0-9]+", re.sub(r"\[[^\]]*\]|\d[\d,]*\s*[억조만][가-힣]*", " ", title))
    return {w[:3] for w in words if len(w) >= 2 and w not in GENERIC and w[:3] not in {g[:3] for g in GENERIC}}


# shortcut: 최근 자주 나온 이름만 적었다. 새 이름의 기사가 여러 번 겹쳐 나오면 여기에 더한다.
PEOPLE = {"서장훈", "이병헌", "손예진", "김희애", "박중훈", "송혜교", "하정우", "이준호", "김지원", "양세형", "정용화", "원빈", "김태희", "이승엽"}
AREAS = {"강남", "여의도", "성수", "판교", "분당", "마곡", "명동", "홍대", "종로", "용산", "잠실", "도심"}


def _same_topic(x: tuple, y: tuple) -> bool:
    """사건은 달라도 하나만 보여 줄 기사: 같은 유명인의 건물, 같은 지역의 같은 공실률 통계 (새 기사를 남긴다)"""
    (a, fa, ka, _), (b, fb, kb, _) = x, y
    return bool(ka & kb & PEOPLE) or ("공실" in a & b and any("." in f for f in fa & fb) and ka & AREAS == kb & AREAS)


def _similar(x: tuple, y: tuple) -> bool:
    (a, fa, ka, wa), (b, fb, kb, wb) = x, y
    if not a or not b:
        return False
    if fa and fb and not (fa & fb):
        return False  # 둘 다 %가 있는데 숫자가 다르면 다른 기사
    if len(ka & kb) >= 2 and len(a & b) / min(len(a), len(b)) >= 0.3:
        return True   # 같은 회사·장소 이름이 2개 이상 겹치고 글자도 꽤 비슷하면 같은 사건
    if wa & wb and (ka & kb) - {"강남"}:
        return True   # 145억처럼 딱 떨어지지 않는 금액과 이름이 함께 같으면 같은 거래 기사
    inter = len(a & b)
    # 제목 글자쌍이 짧은 쪽 기준 60% 이상 겹치면 같은 기사로 본다
    return inter / min(len(a), len(b)) >= 0.6

# ---------------------------------------------------------------- 빌딩러너 칼럼 (네이버 블로그 글)
NAVER_BLOG_ID = "morrison119"


def _plain(htmltext: str, n: int = 160) -> str:
    t = re.sub(r"<[^>]+>", " ", html.unescape(htmltext or ""))
    t = re.sub(r"\s+", " ", t).strip()
    return t if len(t) <= n else t[: n - 1].rstrip() + "…"


def _blog_og_image(link: str) -> str:
    """글 페이지(모바일)의 대표 이미지(og:image)."""
    m = re.search(r"blog\.naver\.com/([^/]+)/(\d+)", link)
    if not m:
        return ""
    try:
        page = get(f"https://m.blog.naver.com/{m.group(1)}/{m.group(2)}", timeout=15).decode("utf-8", "ignore")
        og = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', page) \
            or re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image', page)
        return html.unescape(og.group(1)) if og else ""
    except Exception as e:
        log(f"칼럼 이미지 실패 ({link}): {e}")
        return ""


def fetch_blog(known_images: dict | None = None) -> list:
    out = []
    for url in (f"https://rss.blog.naver.com/{NAVER_BLOG_ID}.xml", f"https://blog.rss.naver.com/{NAVER_BLOG_ID}.xml"):
        try:
            root = ET.fromstring(get(url))
            for it in root.iter("item"):
                title = _clean_title(_text(it, "title"))
                link = _text(it, "link").split("?")[0]
                if not title or not link:
                    continue
                desc = _text(it, "description")
                m = re.search(r'<img[^>]+src=["\']([^"\']+)', html.unescape(desc or ""))
                out.append({"type": "blog", "title": title, "link": link,
                            "date": _parse_date(_text(it, "pubDate")),
                            "summary": re.sub(r"^\s*\d+\.\s*", "", _plain(desc)),   # 본문 첫머리의 "1. " 번호 제거
                            "image": m.group(1) if m else (known_images or {}).get(link, ""),
                            "tag": _text(it, "category")})
            for x in out:
                if not x["image"] and elapsed() < BUDGET_TOTAL:
                    x["image"] = _blog_og_image(x["link"])
            log(f"칼럼 블로그: {len(out)}건, 이미지 {sum(1 for x in out if x['image'])}건 ({url})")
            return out
        except Exception as e:
            log(f"칼럼 블로그 실패 ({url}): {e}")
    return out


def _image_bytes(url: str) -> int:
    """이미지를 받아 크기(바이트)를 잰다. 이미지가 아니거나 실패하면 0."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://m.blog.naver.com/"})
        with urllib.request.urlopen(req, timeout=10) as r:
            if not (r.headers.get("Content-Type") or "").startswith("image/"):
                return 0
            return len(r.read(3_000_000))
    except Exception:
        return 0


def _bigger_image(x: dict) -> None:
    """RSS가 주는 대표 이미지는 작은 썸네일(type=s3)이라 크게 보면 흐리다.
    글 페이지의 og:image와 큰 크기 주소 후보를 실제로 받아 보고 가장 큰 것을 쓴다. 원래 주소는 thumb에 남긴다."""
    orig = x.get("thumb") or x.get("image") or ""
    cands = []
    og = _blog_og_image(x["link"])
    if og:
        cands.append(og)
    if orig and re.search(r"type=\w+", orig):
        cands += [re.sub(r"type=\w+", t, orig) for t in ("type=w966", "type=w800", "type=w2")]
    best, size = orig, _image_bytes(orig) if orig else 0
    for u in cands:
        n = _image_bytes(u)
        if n > size * 1.2:
            best, size = u, n
    if orig:
        x["thumb"] = orig
    x["image"] = best
    x["imgChecked"] = True
    log(f"  칼럼 이미지 {size // 1024}KB {'(큰 이미지)' if best != orig else '(원본 유지)'} | {x['title'][:24]}")


def fetch_columns(prev: list) -> list:
    """블로그 RSS는 최근 글 몇 편만 주므로, 지난 데이터와 합쳐 글이 계속 쌓이게 한다."""
    prev = [x for x in (prev or []) if x.get("type") == "blog" and x.get("link") and x.get("title")]
    known = {x["link"]: x["image"] for x in prev if x.get("image")}
    by = {x["link"]: x for x in prev}
    for x in fetch_blog(known):
        if x["title"]:
            old = by.get(x["link"], {})
            if old.get("imgChecked"):
                x = {k: v for k, v in x.items() if k != "image"}   # 이미 찾아 둔 큰 이미지를 RSS 썸네일로 덮지 않는다
            by[x["link"]] = {**old, **{k: v for k, v in x.items() if v or k not in old}}
    out = sorted(by.values(), key=lambda x: x.get("date") or "", reverse=True)[:300]
    n = 0
    for x in out:   # 아직 큰 이미지를 찾아보지 않은 글만 (한 번에 20편까지)
        if not x.get("imgChecked") and n < 20 and elapsed() < BUDGET_TOTAL:
            _bigger_image(x); n += 1
    for x in out:
        m = re.search(r"/(\d+)$", x["link"])
        x["id"] = m.group(1) if m else ""
        x["summary"] = re.sub(r"^\s*\d+\.\s*", "", x.get("summary") or "")
    return out


# ---------------------------------------------------------------- 실행
# ---------------------------------------------------------------- 한국부동산원 R-ONE: 상업용부동산 임대동향조사
REB_BASE = "https://www.reb.or.kr/r-one/openapi/"
REB_TYPES = {"mid": "중대형 상가", "small": "소규모 상가", "office": "오피스", "f1": "일반 상가(1층)"}


def _reb(key: str, op: str, **params) -> tuple[dict, list]:
    q = {"KEY": key, "Type": "json", "pIndex": "1", "pSize": "1000", **params}
    url = REB_BASE + op + "?" + urllib.parse.urlencode(q)
    last = None
    for attempt in range(4):
        try:
            j = json.loads(get(url, timeout=40))
            blk = j.get(op.replace(".do", "")) or []
            head, rows = {}, []
            for part in blk:
                for h in part.get("head", []):
                    head.update(h)
                rows = part.get("row", rows)
            code = (head.get("RESULT") or j.get("RESULT") or {}).get("CODE", "")
            if code and code not in ("INFO-000", "INFO-200"):
                raise RuntimeError(f"{op} {code}")
            return head, rows
        except Exception as e:  # R-ONE은 가끔 연결을 끊는다
            last = e
            time.sleep(3 * (attempt + 1))
    raise last  # type: ignore[misc]


def _reb_tables(key: str) -> list:
    out, page = [], 1
    while page < 10:
        h, rows = _reb(key, "SttsApiTbl.do", pIndex=str(page))
        out += rows
        if len(out) >= int(h.get("list_total_count") or 0) or not rows:
            break
        page += 1
    return out


def _pick_table(tbls: list, kind: str, typ: str, series: bool = False) -> dict | None:
    """'임대동향 지역별 {kind}(...)_{typ}' 중 가장 최근 기준(예: 2026년3분기~) 표. series=True면 (시계열) 표."""
    best, rank = None, (-1, -1)
    for t in tbls:
        nm = t.get("STATBL_NM", "")
        m = re.fullmatch(rf"임대동향 지역별 {kind}\((.+?)\)_{re.escape(typ)}", nm)
        if not m:
            continue
        label = m.group(1)
        if series:
            if label == "시계열":
                return t
            continue
        y = re.match(r"(\d{4})년(?:(\d)분기)?", label)
        r = (int(y.group(1)), int(y.group(2) or 0)) if y else (0, 0)
        if r > rank:
            best, rank = t, r
    return best


def _reb_rows(key: str, sid: str, period: str = "") -> list:
    """서울 행만. period를 주면 그 분기만 요청한다(무시되면 전체를 받아 거른다)."""
    out, page = [], 1
    extra = {"WRTTIME_IDTFR_ID": period} if period else {}
    while page < 30:
        h, rows = _reb(key, "SttsApiTblData.do", STATBL_ID=sid, DTACYCLE_CD="QY", pIndex=str(page), **extra)
        out += [r for r in rows if str(r.get("CLS_FULLNM", "")).startswith("서울") and (not period or r.get("WRTTIME_IDTFR_ID") == period)]
        total = int(h.get("list_total_count") or 0)
        if page * 1000 >= total or not rows:
            break
        page += 1
    return out


def fetch_rent(key: str, prev: dict | None) -> dict | None:
    now = dt.datetime.now(KST)
    if prev and prev.get("fetchedAt") and prev.get("v") == 2:
        try:
            if now - dt.datetime.fromisoformat(prev["fetchedAt"]) < dt.timedelta(hours=20):
                log(f"임대동향: 하루 안에 받은 값 사용 ({prev.get('label')})")
                return prev
        except ValueError:
            pass
    tbls = _reb_tables(key)
    log(f"임대동향: 통계표 {len(tbls)}개")
    vac = {k: _pick_table(tbls, "공실률", t) for k, t in REB_TYPES.items()}
    rent = {k: _pick_table(tbls, "임대료", t) for k, t in REB_TYPES.items() if k != "f1"}
    idx = {k: _pick_table(tbls, "임대가격지수", t, series=True) for k, t in REB_TYPES.items() if k != "f1"}
    for name, group in (("공실률", vac), ("임대료", rent), ("임대가격지수", idx)):
        log("  " + name + ": " + ", ".join(f"{k}={(t or {}).get('STATBL_NM', '없음')}" for k, t in group.items()))
    if not vac.get("mid"):
        return None
    base_m = re.search(r"\((.+?)\)", vac["mid"].get("STATBL_NM", ""))
    base = base_m.group(1) if base_m else ""

    areas: dict = {}
    units: dict = {}
    period = ""

    def put(kind: str, typ: str, rows: list, field: str) -> None:
        for r in rows:
            path = r["CLS_FULLNM"].replace("서울>도심지역>도심지역", "서울>도심지역")
            a = areas.setdefault(path, {"path": path, "name": r.get("CLS_NM", ""), "level": path.count(">")})
            a.setdefault(typ, {})[field] = r.get("DTA_VAL")
            units[f"{kind}"] = r.get("UI_NM") or units.get(kind, "")

    for typ, t in vac.items():
        if not t:
            continue
        rows = _reb_rows(key, t["STATBL_ID"])
        ps = sorted({r["WRTTIME_IDTFR_ID"] for r in rows})
        if not ps:
            continue
        period = max(period, ps[-1])
        put("vac", typ, [r for r in rows if r["WRTTIME_IDTFR_ID"] == ps[-1]], "vac")
    for typ, t in rent.items():
        if t:
            rows = _reb_rows(key, t["STATBL_ID"])
            ps = sorted({r["WRTTIME_IDTFR_ID"] for r in rows})
            if ps:
                put("rent", typ, [r for r in rows if r["WRTTIME_IDTFR_ID"] == ps[-1]], "rent")
    if not period:
        return None
    y, q = int(period[:4]), int(period[4:])
    back = lambda n: f"{y + (q - 1 - n) // 4}{(q - 1 - n) % 4 + 1:02d}"
    keep = [back(n) for n in range(11, -1, -1)]   # 최근 12분기
    for typ, t in idx.items():
        if not t:
            continue
        series: dict = {}
        for r in _reb_rows(key, t["STATBL_ID"]):
            if r.get("WRTTIME_IDTFR_ID") in keep and isinstance(r.get("DTA_VAL"), (int, float)):
                p = r["CLS_FULLNM"].replace("서울>도심지역>도심지역", "서울>도심지역")
                series.setdefault(p, {})[r["WRTTIME_IDTFR_ID"]] = r["DTA_VAL"]
        for p, ser in series.items():
            if p not in areas or period not in ser:
                continue
            d = areas[p].setdefault(typ, {})
            v = ser[period]
            if ser.get(back(1)):
                d["idxQ"] = round((v / ser[back(1)] - 1) * 100, 2)
            if ser.get(back(4)):
                d["idxY"] = round((v / ser[back(4)] - 1) * 100, 2)
            d["hist"] = [[k, round(ser[k], 2)] for k in keep if k in ser]
    out = {
        "v": 2, "period": period, "label": f"{y}년 {q}분기", "base": base, "fetchedAt": now.isoformat(timespec="minutes"),
        "source": "한국부동산원 상업용부동산 임대동향조사", "units": units,
        "areas": sorted(areas.values(), key=lambda a: (a["level"], a["path"])),
    }
    for k in ("vac", "rent"):
        for a in out["areas"]:
            for typ in REB_TYPES:
                if typ in a and isinstance(a[typ].get(k), (int, float)):
                    a[typ][k] = round(a[typ][k], 2)
    n = sum(1 for a in out["areas"] if a["level"] == 2)
    log(f"임대동향 {out['label']}: 서울 상권 {n}곳, 단위 {units}")
    return out


def main() -> int:
    now = dt.datetime.now(KST)
    prev = {}
    try:  # 배포된 사이트의 최신 데이터 (월별 실거래·뉴스 누적에 씀)
        # 회원제에서는 공개된 live.json 에 전체 거래가 없어, 워크플로가 조회 서버에서 받아 둔 파일을 쓴다
        prev = json.loads(Path(os.environ["PREV_LIVE"]).read_text(encoding="utf-8") if os.environ.get("PREV_LIVE") else get(PUBLISHED_URL, timeout=15))
        log("지난 데이터: 배포된 사이트에서 읽음")
    except Exception as e:
        log(f"지난 데이터: 배포본을 읽지 못해 저장소 파일 사용 ({e})")
    if not prev and OUT.exists():
        try:
            prev = json.loads(OUT.read_text(encoding="utf-8"))
        except Exception:
            prev = {}

    data = {"updatedAt": now.isoformat(timespec="minutes")}
    # 한 지표만 실패해도 나머지는 새 값으로, 실패한 지표는 지난 값으로 채운다
    data["rates"] = {**prev.get("rates", {}), **fetch_ecos(now.date())}

    key = (os.environ.get("DATA_GO_KR_KEY") or "").strip()
    log("실거래 서비스키: " + ("있음" if key else "없음 (DATA_GO_KR_KEY 비어 있음, 실거래 수집 건너뜀)"))
    cache = {}
    hist = (prev.get("deals") or {}).get("history") or {}
    for r in hist.get("rows", []):
        cache.setdefault(r["date"][:4] + r["date"][5:7], []).append({k: v for k, v in r.items() if k != "perPyeong"})
    for m in hist.get("months", []):
        cache.setdefault(m, [])
    backup_path = OUT.parent / "deals_backup.json"
    prev_deals = prev.get("deals") or {}
    last_ok = prev_deals.get("lastOk") or ""
    if backup_path.exists():
        try:
            bk = json.loads(backup_path.read_text(encoding="utf-8"))
            for m, rs in bk.get("months", {}).items():
                if not cache.get(m) and rs:
                    cache[m] = rs
                    last_ok = last_ok or bk.get("asOf", "")
                    log(f"실거래 {m}: 비어 있어 사본({bk.get('asOf')})에서 {len(rs)}건 복구")
        except Exception as e:
            log(f"실거래 사본 읽기 실패: {e}")
    res = fetch_deals(key, now.date(), cache, last_ok, hist.get("noShare")) if key else None
    deals = res[0] if res else prev.get("deals")  # 이번에 실패하면 지난번 값을 유지
    if deals:
        data["deals"] = deals
        h = deals.get("history", {})
        log(f"실거래 누적: {len(h.get('months', []))}개월, {len(h.get('rows', []))}건")

    reb_key = (os.environ.get("REB_KEY") or "").strip()
    rent = None
    if reb_key:
        try:
            rent = fetch_rent(reb_key, prev.get("rent"))
        except Exception as e:
            log(f"임대동향 실패, 지난 값 유지: {e}")
    if rent or prev.get("rent"):
        data["rent"] = rent or prev.get("rent")
        # 분기 리포트용 보관: 분기마다 추이 그래프를 뺀 요약을 남긴다 (최근 12분기)
        arch = dict(prev.get("rentArchive") or {})
        cur = data["rent"]
        if cur.get("period"):
            arch[cur["period"]] = {k: cur.get(k) for k in ("period", "label", "base", "source", "units")}
            arch[cur["period"]]["areas"] = [{k: ({kk: vv for kk, vv in v.items() if kk != "hist"} if isinstance(v, dict) else v)
                                              for k, v in a.items()} for a in cur.get("areas", [])]
        data["rentArchive"] = {k: arch[k] for k in sorted(arch)[-12:]}

    data["news"] = fetch_news(now, prev.get("news", []))
    by = {}
    for x in data["news"]:
        by[x["section"]] = by.get(x["section"], 0) + 1
    log(f"뉴스 합계 {len(data['news'])}건 {by}")
    log(f"뉴스 원문 링크 {sum(not _is_gnews(x['link']) for x in data['news'])}건 / 구글 뉴스 링크 {sum(_is_gnews(x['link']) for x in data['news'])}건")
    for x in data["news"][:8]:
        log(f"  [{x['section']}] {x['date'][:16]} {x['source']} | {x['title']}")

    data["columns"] = fetch_columns(prev.get("columns", []))
    for x in data["columns"][:5]:
        log(f"  [칼럼 {x['type']}] {(x.get('date') or '')[:10]} | {x['title']}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"저장: {OUT} (금리 {len(data['rates'])}개, 실거래 {'있음' if deals else '없음'})")
    return 0 if data["rates"] or data.get("deals") else 1


if __name__ == "__main__":
    sys.exit(main())
