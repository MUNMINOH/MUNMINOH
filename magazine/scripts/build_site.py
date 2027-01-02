#!/usr/bin/env python3
"""CADENCE 배포용 사이트를 만듭니다 (검색엔진 최적화).

index.html 하나를 바탕으로 페이지마다 실제 주소(/deal/, /guide/ ...)를 만들고,
각 페이지에 제목·설명·대표 주소·공유 이미지·구조화 데이터와
자바스크립트 없이도 읽히는 본문(뉴스·실거래·평당가·칼럼)을 넣습니다.
sitemap.xml, robots.txt, 404.html도 함께 만듭니다.

  python magazine/scripts/build_site.py   # 결과: _site/
"""
from __future__ import annotations

import datetime as dt
import html
import json
import os
import re
import shutil
import urllib.parse
import urllib.request
import statistics
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # magazine/
OUT = ROOT.parent / "_site"
SITE = "https://cadence.bldgrunner.com"
PYEONG = 3.3058
KST = dt.timezone(dt.timedelta(hours=9))
# IndexNow 키 (빙·네이버 등에 새 페이지를 알릴 때 씀. 공개되는 값)
INDEXNOW_KEY = "c572e823172e060b976bb235ecc05f45"
# 검색엔진 소유 확인 코드 (구글 서치 콘솔 / 네이버 서치어드바이저에서 받은 content 값)
# 코드를 받으면 "" 안에 넣고 배포하면 모든 페이지 <head>에 들어갑니다. 비어 있으면 자리 표시 주석만 남습니다.
SITE_VERIFICATION = {
    "naver-site-verification": "8cc9e56efb395448b200fe8914a022becd68a4bc",    # 네이버 서치어드바이저 > 사이트 등록 > HTML 태그의 content 값
    "google-site-verification": "URgxR7qAe_j4gAnep2lBzUl9LofM4-Ti9gYc9xXIIqA",   # 구글 서치 콘솔 > URL 접두어 > HTML 태그의 content 값
}
# Google Analytics 4 측정 ID (예: "G-ABC123XYZ9"). 비어 있으면 분석 코드를 넣지 않습니다.
GA4_ID = "G-NEC1G4EBMW"
SOCIAL = [
    "https://blog.naver.com/morrison119",
    "https://www.youtube.com/@building_runner_official",
    "https://www.threads.net/@building_runner",
    "https://cafe.daangn.com/geonmulju-doego",
    "https://pf.kakao.com/_cdKeX",
]
KAKAO = "https://pf.kakao.com/_cdKeX"
SUBSCRIBE = (f'<p class="foot-note">새 리포트 소식 받기: <a href="{KAKAO}/friend" target="_blank" rel="noopener noreferrer">카카오톡 채널 추가 ↗</a> · '
             '<a href="/feed.xml">RSS</a></p>')

ROUTES = [
    # slug, 경로, 이름, 페이지 제목, 설명
    ("home", "/", "홈", "서울 빌딩 시세·실거래가 | CADENCE 매거진",
     "서울 25개 구 빌딩 실거래가·평당가, 오피스 공실률, 대출 금리와 상업용 부동산 리포트를 3시간마다 정리하는 빌딩러너의 데이터 매거진."),
    ("price", "/price/", "시세", "서울 빌딩 시세: 권역·구·동별 평당가 | CADENCE",
     "국토교통부 실거래로 계산한 서울 빌딩 토지·연면적 평당가. 25개 구 평당가와 월별 거래 건수, 로그인하면(무료) 권역·동별, 준공 연도별·용도별 평당가까지."),
    ("deal", "/deal/", "실거래", "서울 빌딩 매매 실거래가 검색 | CADENCE",
     "국토교통부 신고 자료로 서울 빌딩·꼬마빌딩 매매 최근 거래와 두 달간 큰 거래, 매매 뉴스를 봅니다. 로그인하면(무료) 12개월 전체를 구·용도·금액대·기간별로 검색합니다."),
    ("report", "/report/", "시장 리포트", "상업용 부동산 시장 리포트: 오피스 공실률·거래액·금리 | CADENCE",
     "한국부동산원·알스퀘어·JLL·CBRE의 분기 오피스 공실률과 거래액, 금리와 은행 대출 금리를 한곳에 모았습니다."),
    ("policy", "/guide/", "건물주 가이드", "건물주 가이드: 빌딩 취득세·중개보수·상가임대차보호법·RTI 계산기 | CADENCE",
     "빌딩 취득세 4.6%, 중개보수 0.9% 이내, 건물분 부가세, 상가임대차보호법 환산보증금, 임대업 대출 RTI 기준을 근거 법령과 함께 정리하고 계산기로 확인합니다."),
    ("news", "/news/", "뉴스", "상업용 부동산 뉴스: 오피스·빌딩 매매·상가·정책 | CADENCE",
     "오피스·상가·빌딩 매매·정책 등 상업용 부동산 뉴스를 언론사 원문 링크로 모았습니다. 3시간마다 갱신합니다."),
    ("column", "/column/", "칼럼", "빌딩러너 칼럼: 상권과 빌딩 가치 분석 | CADENCE",
     "빌딩러너가 상권과 빌딩 가치를 숫자로 풀어 쓴 칼럼을 모았습니다."),
    ("insight", "/insight/", "빌딩러너 인덱스", "빌딩러너 인덱스: 꼬마빌딩 평당가·매수 주체·용도지역별 시세 | CADENCE",
     "국토교통부 실거래로 CADENCE가 직접 계산한 서울 빌딩 지표. 50억 미만 꼬마빌딩 평당가 추이, 개인·법인 매수·매도 흐름, 용도지역별 평당가, 동별 순위, 금리와 거래량."),
    ("lookup", "/lookup/", "내 건물 시세 비교", "내 빌딩 시세 비교: 지번으로 공시지가·건축물대장·동네 실거래 | CADENCE",
     "서울 구·동·지번을 넣으면 그 필지의 개별공시지가 10년 추이와 건축물대장(연면적·층수·준공·용적률·층별 용도)을 한 화면에서 봅니다. 로그인하면(무료) 비슷한 건물 실거래와 비교할 수 있습니다."),
    ("brokers", "/brokers/", "중개소 개업 분석", "서울 동네별 부동산 중개소 개업 분석: 경쟁강도·예상 매출·세대수 | CADENCE",
     "서울 425개 동의 중개소 수와 경쟁강도를 동 이름이나 지도로 확인합니다. 로그인하면(무료) 중개소 1곳당 예상 월매출, 올해 새로 등록한 중개소, 배후 세대수도 봅니다."),
    ("dealsheet", "/deal-sheet/", "주간 딜 시트", "이번 주 서울 빌딩 딜 시트: 새로 공개된 매매 실거래 | CADENCE",
     "최근 7일 동안 국토교통부 실거래 자료에 새로 공개된 서울 빌딩 매매 거래를 금액 순으로 모았습니다. 매주 자동으로 쌓입니다."),
    ("about", "/about/", "소개", "CADENCE 소개: 건물주·예비 건물주를 위한 서울 빌딩 데이터 | CADENCE",
     "CADENCE가 무엇을 어떻게 만드는지, 건물주·예비 건물주·매도 검토 중인 분이 어떻게 쓰면 되는지, 데이터 출처와 한계, 의뢰 진행 방식과 개인정보 처리를 정리했습니다."),
    ("inquiry", "/inquiry/", "매도·매수 의뢰", "빌딩 매도·매수 의뢰 | CADENCE",
     "팔고 싶은 빌딩, 찾고 있는 빌딩을 남겨 주세요. 빌딩러너가 조건을 검토해 연락드립니다."),
    ("sell", "/sell/", "매도 의뢰", "빌딩 매도 의뢰 | CADENCE",
     "팔고 싶은 빌딩의 지번과 조건을 남겨 주세요. 빌딩러너가 검토해 연락드립니다."),
    ("buy", "/buy/", "매수 의뢰", "빌딩 매수 의뢰 | CADENCE",
     "찾고 있는 빌딩의 지역과 예산을 남겨 주세요. 빌딩러너가 검토해 연락드립니다."),
]
# 예전 주소 → 새 주소
REDIRECTS = {"/market/": "/news/", "/building/": "/news/", "/players/": "/news/", "/data/": "/price/",
             # 보관 기능 전에 1년 범위를 벗어나 사라진 월간 리포트 → 리포트 목록
             "/report/2025-11/": "/report/", "/report/2025-12/": "/report/"}
GU_SLUG = {"강남구": "gangnam", "서초구": "seocho", "송파구": "songpa", "강동구": "gangdong", "종로구": "jongno", "중구": "jung",
           "용산구": "yongsan", "성동구": "seongdong", "광진구": "gwangjin", "동대문구": "dongdaemun", "중랑구": "jungnang", "성북구": "seongbuk",
           "강북구": "gangbuk", "도봉구": "dobong", "노원구": "nowon", "은평구": "eunpyeong", "서대문구": "seodaemun", "마포구": "mapo",
           "양천구": "yangcheon", "강서구": "gangseo", "구로구": "guro", "금천구": "geumcheon", "영등포구": "yeongdeungpo", "동작구": "dongjak", "관악구": "gwanak"}
TOPIC = {"market": "시장·임대", "deal": "매매·투자", "building": "개발·리모델링", "policy": "정책·세금·금융", "players": "운용사·기관"}

e = lambda s: html.escape(str(s or ""), quote=True)


def eok(manwon: float) -> str:
    return f"{manwon / 10000:,.1f}"


def med(vals):
    vals = [v for v in vals if v and v > 0]
    return statistics.median(vals) if vals else 0


def land_py(r):
    return r["amount"] / (r["landArea"] / PYEONG) if r.get("landArea") else 0


def gfa_py(r):
    return r["amount"] / (r["buildingArea"] / PYEONG) if r.get("buildingArea") else 0


# ---------------------------------------------------------------- 사전 렌더링 본문
def news_list(news, limit=20):
    if not news:
        return ""
    items = "".join(
        f'<li><a href="{e(n["link"])}" rel="noopener noreferrer" target="_blank"><small>{e(TOPIC.get(n.get("section"), ""))}</small> <b>{e(n["title"])}</b>'
        f'<small>{e(n.get("source"))} · {e((n.get("date") or "")[:10])}</small></a></li>' for n in news[:limit])
    return f'<ol class="headlines">{items}</ol>'


def head(title, desc):
    return f'<section class="cat-head"><div><h1>{e(title)}</h1><p>{e(desc)}</p></div></section>'


# 페이지 제목은 index.html 한 곳에서만 정한다: 미리 그린 제목과 화면 제목이 다르면 열 때 글자가 바뀐다
_SPA = (ROOT / "index.html").read_text(encoding="utf-8")
CATS = {k: (n, h, d) for k, n, h, d in re.findall(r'^  (\w+):\s+\{ name: "([^"]+)",.*? h1: "([^"]+)", desc: "([^"]+)" \}', _SPA, re.M)}
HOME_H1 = re.search(r'<section class="hero".*?<h1>(.*?)</h1>', _SPA, re.S).group(1)
assert not re.search(r"[<$]", HOME_H1), "홈 h1 에는 글자만 넣어 주세요"
assert {"price", "deal", "report", "policy", "news", "column"} <= CATS.keys(), "index.html 의 CATS 형식이 바뀌었습니다"


SHARE_OUT = False   # build() 에서 정한다: 모든 달에서 지분 거래를 실제로 뺐을 때만 '제외'라고 쓴다


def share_note():
    return "지분 거래 제외" if SHARE_OUT else "지분 거래가 일부 섞여 있음"


def cat_head(slug):
    name, h1, desc = CATS[slug]
    t1, *t2 = h1.split(" · ")
    sub = f'<span class="h1-sub"><span class="sr-only"> · </span>{e(" · ".join(t2))}</span>' if t2 else ""
    return f'<section class="cat-head"><div><h1>{e(t1)}{sub}</h1><p>{e(desc)}</p></div></section>'


# ---------------------------------------------------------------- 회원제: 로그인 전에는 일부만 공개
# 켜는 곳은 .github/workflows/magazine-pages.yml 의 MEMBER_ON 하나. 꺼져 있으면 전부 공개한다.
MEMBER_ON = os.environ.get("MEMBER_ON") == "1"
NAVER_FROM = os.environ.get("NAVER_FROM", "")   # 네이버 로그인을 연 날짜. 비어 있으면 단추와 안내를 내보내지 않는다
GOOGLE_FROM = os.environ.get("GOOGLE_FROM", "")   # 구글 로그인을 연 날짜. 비어 있으면 단추와 안내를 내보내지 않는다
LOGIN_BY = "·".join(["카카오"] + ["네이버"] * bool(NAVER_FROM) + ["구글"] * bool(GOOGLE_FROM))
PRIVACY = {"officer": "문민오", "email": "mtreeoh@gmail.com", "from": "2026년 12월 23일"}   # 개인정보 보호책임자, 연락 메일, 시행일. 비어 있으면 회원제를 켤 수 없다
MEMBER_OUT = ROOT.parent / "_member.json"            # 회원용 전체 자료. _site 밖에 두고 워크플로가 조회 서버로 보낸다
PUB_DEALS = 10   # 로그인 전에 보이는 최근 거래 (구별로는 3건)


def lock(kind, what, **attrs):
    """로그인하면 index.html 의 fillLocks 가 같은 자리에 자료를 채운다."""
    a = "".join(f' data-{k}="{e(v)}"' for k, v in attrs.items())
    return (f'<div class="lock" data-lock="{kind}" data-what="{e(what)}"{a}><p><b>{e(what)}</b> 로그인하면 볼 수 있어요. 무료이고, 이름과 연락처는 받지 않아요.</p>'
            '<a class="btn" data-login href="https://api.bldgrunner.com/auth/kakao">로그인하고 보기</a></div>')


def public_live(data, col_html):
    """로그인 전에 내려보내는 live.json. 전체 거래 목록 대신 index.html 이 쓰는 구별 값과 최근 거래만 넣는다."""
    D = data["deals"]
    H = D["history"]
    rows, ms = sorted(H["rows"], key=lambda r: r["date"], reverse=True), H["months"]

    def quant(vals, p):   # index.html quant 와 같은 계산
        a = sorted(v for v in vals if v > 0)
        i = (len(a) - 1) * p
        lo = int(i)
        return a[lo] + (a[min(lo + 1, len(a) - 1)] - a[lo]) * (i - lo)

    def agg(rs):   # index.html aggOf 와 같은 값
        lands = [land_py(r) for r in rs]
        half = lambda m: [land_py(r) for r in rs if month_key(r) in m]
        old, new = half(ms[-12:-6]), half(ms[-6:])
        chg = (med(new) / med(old) - 1) * 100 if len(ms) >= 12 and len(old) >= 3 and len(new) >= 3 and med(old) else None
        return {"n": len(rs), "amt": med([r["amount"] for r in rs]), "land": med(lands), "gfa": med([gfa_py(r) for r in rs]), "chg": chg,
                "kk": sum(r["amount"] < KKOMA for r in rs), "q": [quant(lands, .25), quant(lands, .75)] if len(rs) >= 4 and any(lands) else None}

    def month(m):
        rs = [r for r in rows if month_key(r) == m]
        return {"m": m, "n": len(rs), "land": med([land_py(r) for r in rs]), "sum": sum(r["amount"] for r in rs), "amt": med([r["amount"] for r in rs]),
                "kk": sum(r["amount"] < KKOMA for r in rs), "big": sum(r["amount"] >= 1000000 for r in rs), "corp": sum(r.get("buyer") == "법인" for r in rs)}
    today = dt.datetime.now(KST).date()
    seen = {}
    for r in rows:
        if r.get("seen") and r["seen"] >= (today - dt.timedelta(days=30)).isoformat():
            seen[r["seen"]] = seen.get(r["seen"], 0) + 1
    by = {gu: [r for r in rows if r["gu"] == gu] for gu in GU_SLUG}
    few = {id(r): r for r in rows[:PUB_DEALS] + [r for rs in by.values() for r in rs[:3]]}
    week = sheet_rows(rows, today - dt.timedelta(days=6), today)
    pub = {"all": agg(rows), "gu": {gu: agg(rs) for gu, rs in by.items() if rs}, "months": [month(m) for m in ms],
           "bands": [sum(lo <= r["amount"] < (hi or float("inf")) for r in rows) for lo, hi in ((0, 500000), (500000, 1000000), (1000000, 3000000), (3000000, 10000000), (10000000, 0))],
           "recent30": sum(r["date"] >= (today - dt.timedelta(days=30)).strftime("%Y.%m.%d") for r in rows),
           "seen": seen, "week": week[:5], "weekN": sum(r["n"] for r in week), "col": col_html,
           "rows": sorted(few.values(), key=lambda r: r["date"], reverse=True)}
    return {**data, "deals": {**D, "top": D.get("top", [])[:5], "history": {**H, "rows": [], "pub": pub}}}


def write_member_split(data, col_html):
    """공개 폴더에는 일부만 남기고, 전체는 MEMBER_OUT 에 모은다."""
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    d = OUT / "data"
    B = json.loads((d / "brokers.json").read_text(encoding="utf-8"))
    weekly = d / "weekly.json"
    hidden = ("fee", "new", "hh", "s", "r")
    MEMBER_OUT.write_text(dump({"live": data, "weekly": json.loads(weekly.read_text(encoding="utf-8")) if weekly.exists() else None,
                                "brokersTop": brokers_tops(B), "brokers": {x["c"]: {k: x[k] for k in hidden} for x in B["d"]}}), encoding="utf-8")
    B["d"] = [{k: v for k, v in x.items() if k not in hidden} for x in B["d"]]
    (d / "brokers.json").write_text(dump(B), encoding="utf-8")
    (d / "live.json").write_text(dump(public_live(data, col_html)), encoding="utf-8")
    for f in (weekly, d / "deals_backup.json"):
        f.unlink(missing_ok=True)


def privacy_page():
    P = PRIVACY
    row = lambda heads, c: "<tr>" + "".join(f'<td class="lead"><b>{x}</b></td>' if i == 0 else f'<td data-l="{heads[i]}">{x}</td>' for i, x in enumerate(c)) + "</tr>"
    tbl = lambda heads, rows_: ('<div class="table-scroll"><table class="deals policy"><thead><tr>' + "".join(f"<th>{h}</th>" for h in heads)
                                + "</tr></thead><tbody>" + "".join(row(heads, r) for r in rows_) + "</tbody></table></div>")
    mail = f'<a href="mailto:{e(P["email"])}">{e(P["email"])}</a>'
    return (
        '<section class="cat-head"><div><h1>개인정보 처리방침</h1>'
        '<p>CADENCE(빌딩러너)가 어떤 정보를 왜 받고, 언제 지우는지 적었습니다.</p></div></section>'
        '<section><h2>1. 받는 정보와 보유 기간</h2>' + tbl(("언제", "받는 정보", "쓰는 곳", "보유 기간"), (
            ("매도·매수 의뢰", "이름, 연락처, 의뢰 내용", "의뢰 상담과 회신", "상담 종료 후 1년. 요청하시면 바로 삭제"),
            (LOGIN_BY + " 로그인", "저장하는 개인정보 없음", "회원용 자료 열기", "로그인 유지 쿠키만 30일"),
            ("아이디 회원가입", "아이디, 되돌릴 수 없게 바꾼 비밀번호, 가입일, 마지막 로그인 날짜", "로그인과 회원용 자료 열기", "탈퇴하실 때까지. 1년 동안 로그인하지 않으면 삭제. 잘못된 시도를 막으려고 시도한 아이디, IP 주소를 알아볼 수 없게 바꾼 값, 시도 횟수를 최대 이틀 보관"),
            ("사이트 방문", "브라우저마다 만든 무작위 번호, Google Analytics 쿠키", "방문자 수와 이용 통계, 소개 페이지의 두 가지 화면을 나눠 보여 주고 비교하기", "무작위 번호는 서버 기록 약 30일, 브라우저에는 지울 때까지(쿠키는 최대 1년). Google Analytics 쿠키는 마지막 방문부터 최대 2년")))
        + (f'</section><section><h2>2. 로그인과 탈퇴</h2><p>{LOGIN_BY} 계정으로 로그인하시면 그 회사에서 로그인을 마쳤다는 확인만 받습니다. 이름, 이메일, 전화번호, 프로필은 요청하지 않으며, 확인 과정에서 받는 값도 저장하지 않습니다. '
           '연결을 끊으려면 ' + LOGIN_BY + ' 계정의 연결된 서비스 관리 화면을 이용해 주세요.'
           + (' 네이버는 로그인한 분들의 성별·연령대를 묶은 통계를 운영자에게 보여 줍니다.' if NAVER_FROM else '') + '</p>'
           '<p>아이디로 가입하신 분은 아래에서 바로 탈퇴하실 수 있습니다. 만 14세 미만은 가입할 수 없습니다. 아이디 회원 정보는 회원 서비스를 제공하는 데 필요해 처리합니다(개인정보 보호법 제15조 제1항 제4호). 탈퇴하시면 바로 지우며, 저장 서비스(Cloudflare)의 복구용 기록에는 최대 30일 남을 수 있습니다.</p><p><button type="button" class="btn ghost" data-own="leave">아이디 회원 탈퇴</button></p></section>')
        + '<section><h2>3. 정보를 처리해 주는 회사와 국외 이전</h2><p>아래 회사의 서비스를 거쳐 정보를 보관하거나 전달합니다. 서비스를 이용하시는 시점에 네트워크로 전송됩니다.</p>'
        + tbl(("회사 (나라)", "넘어가는 정보", "하는 일", "보유 기간", "연락처"), (
            ("Cloudflare, Inc. (미국)", "의뢰 내용, 아이디와 비밀번호, 조회한 지번, 방문 무작위 번호, 접속 정보(IP 주소)", "의뢰 전달, 지번 조회, 로그인 처리, 방문자 수 집계", "의뢰는 전달만 하고 보관하지 않음. 지번 조회 결과는 최대 하루. 회원 정보와 방문 번호는 1번 표와 같음", "dpo@cloudflare.com"),
            ("Notion Labs, Inc. (미국)", "이름, 연락처, 의뢰 내용", "의뢰 보관", "1번 표와 같음", "team@makenotion.com"),
            ("Google LLC (미국)", "이용 통계 쿠키, 방문한 페이지, 누른 기능과 고른 구·동, 접속 정보(IP 주소)", "Google Analytics, 글꼴 제공", "이용자별 통계 기록은 최대 14개월", '<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">개인정보 안내</a>'),
            ("GitHub, Inc. (미국)", "접속 정보(IP 주소)", "사이트 화면 제공", "그 회사의 방침에 따름", '<a href="https://docs.github.com/ko/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener">개인정보 안내</a>')))
        + '<p>의뢰 내용이 해외로 넘어가는 것을 원하지 않으시면 의뢰서를 보내지 않으시면 됩니다. 이 경우 의뢰 접수만 이용할 수 없습니다. 아이디와 비밀번호가 해외로 넘어가는 것을 원하지 않으시면 아이디로 가입하지 않으시면 됩니다. 이 경우 아이디 로그인만 이용할 수 없습니다. '
        '방문 통계는 브라우저에서 쿠키나 Google Analytics 스크립트를 차단하면 보내지 않습니다. 접속 정보는 사이트를 여는 데 필요해 따로 거부할 수 없습니다. '
        '그 밖의 제3자에게는 법령에 따른 경우가 아니면 제공하지 않습니다.</p></section>'
        '<section><h2>4. 이 기기에 저장되는 정보와 쿠키</h2><p>최근 조회한 지번, 고른 구, 임대차 만료일과 세금 일정 메모, 글자 크기, 마지막 방문 시각은 쓰시는 브라우저에 저장됩니다. '
        '지번을 조회할 때는 그 지번이 조회 서버로 전송되며, 같은 조회를 빨리 보여 드리려고 결과를 최대 하루 임시로 둡니다. 누가 조회했는지는 함께 남기지 않고, 구·동별 조회 횟수와 로그인·가입·탈퇴 횟수만 셉니다. '
        '브라우저 설정에서 쿠키와 사이트 데이터를 지우거나 막을 수 있습니다. 막으면 로그인이 유지되지 않습니다.</p></section>'
        '<section><h2>5. 삭제 방법과 보호 조치</h2><p>보유 기간이 지나거나 목적을 이룬 정보는 보관한 곳에서 지웁니다. 전송은 암호화(HTTPS)하고, 의뢰 내용은 운영자만 볼 수 있게 관리합니다.</p></section>'
        f'<section><h2>6. 요청하실 수 있는 것</h2><p>내 정보의 열람, 정정, 삭제, 처리 정지를 언제든 {mail} 로 요청하실 수 있습니다.</p></section>'
        f'<section><h2>7. 개인정보 보호책임자</h2><p>{e(P["officer"])} · {mail}</p>'
        '<p>다른 곳에 상담하시려면 개인정보침해신고센터(국번 없이 118), 개인정보분쟁조정위원회(1833-6972)를 이용하실 수 있습니다.</p></section>'
        f'<section><p class="foot-note">시행일: {e(P["from"])}. 2026년 12월 26일 변경: 3번 표의 Google 항목에 이용 기록의 내용을, 4번에 횟수만 세는 항목을 자세히 적었습니다. 2026년 12월 29일 변경: 고른 화면(건물주용·업계 종사자용)을 더 이상 저장하거나 세지 않아 3번과 4번에서 뺐습니다. 이미 센 횟수는 400일 안에 지웁니다. 2026년 12월 30일 변경: 아이디 회원가입과 탈퇴 방법을 추가했습니다. 2027년 1월 2일 변경: 1번 표의 사이트 방문에 소개 페이지 화면 비교를 적었습니다. {f'{NAVER_FROM} 변경: 네이버 로그인을 추가했습니다. ' if NAVER_FROM else ''}{f'{GOOGLE_FROM} 변경: 구글 로그인을 추가했습니다. ' if GOOGLE_FROM else ''}내용이 바뀌면 이 페이지에 바뀐 날짜와 함께 알립니다.</p></section>')


def gu_table(rows, limit=None):
    by = {}
    for r in rows:
        by.setdefault(r["gu"], []).append(r)
    stats = sorted(((gu, med([land_py(r) for r in rs]), med([gfa_py(r) for r in rs]), len(rs)) for gu, rs in by.items()),
                   key=lambda x: -x[1])
    if limit:
        stats = stats[:limit]
    body = "".join(f"<tr><td>{e(g)}</td><td>{l:,.0f}</td><td>{f:,.0f}</td><td>{n}</td></tr>" for g, l, f, n in stats)
    return ('<div class="table-scroll"><table class="gustats"><caption>서울 구별 빌딩 평당가 (중위값, 만 원)</caption>'
            '<thead><tr><th>구</th><th>토지 <span class="nb">3.3㎡당</span></th><th>연면적 <span class="nb">3.3㎡당</span></th><th>거래 건수</th></tr></thead>'
            f"<tbody>{body}</tbody></table></div>")


def deals_table(rows, limit=20):
    rows = sorted(rows, key=lambda r: r["date"], reverse=True)[:limit]
    body = "".join(
        f'<tr><td>{e(r["date"])}</td><td><b>서울 {e(r["gu"])} {e(r["dong"])}</b></td><td>{e(r.get("use"))}</td>'
        f'<td><b>{eok(r["amount"])}</b></td><td>{land_py(r):,.0f}</td></tr>' for r in rows)
    return ('<div class="table-scroll"><table class="deals"><caption>최근 서울 빌딩 매매 실거래</caption>'
            '<thead><tr><th>계약일</th><th>위치</th><th>용도</th><th>거래금액 <span class="nb">(억 원)</span></th><th>토지 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th></tr></thead>'
            f"<tbody>{body}</tbody></table></div>")


def columns_list(cols, limit=None):
    cols = [c for c in cols if c.get("type") == "blog"][:limit]
    if not cols:
        return ""
    items = "".join(
        f'<li><a href="{e(col_path(c))}"><b>{e(c["title"])}</b>'
        f'<small>빌딩러너 칼럼 · {e((c.get("date") or "")[:10])}</small></a>'
        + (f'<p>{e(c.get("summary"))}</p>' if c.get("summary") else "") + "</li>" for c in cols)
    return f'<ol class="headlines">{items}</ol>'


def col_path(c):
    return f"/column/{c['id']}/" if c.get("id") else c["link"]


# 칼럼 제목·요약에 나오는 동네 → 실거래 데이터 연결
AREA_STOP = {"내수", "효자", "신정", "중앙", "대흥", "신원", "사직", "공항", "신문", "원서", "화양", "중림", "본동", "광장", "동작"}
# 실거래 동 이름에 없는 널리 쓰는 지명 → 구
AREA_ALIAS = {"압구정": ("강남구", "압구정동"), "가로수길": ("강남구", "신사동"), "청담": "강남구", "테헤란로": "강남구",
              "한남": "용산구", "용리단길": "용산구", "신용산": "용산구", "이태원": "용산구", "해방촌": "용산구",
              "성수": "성동구", "을지로": "중구", "명동": "중구", "여의도": "영등포구", "문래": "영등포구",
              "연남": "마포구", "홍대": "마포구", "합정": "마포구", "망원": "마포구", "잠실": "송파구",
              "익선": "종로구", "서촌": "종로구", "북촌": "종로구", "반포": ("서초구", "반포동")}


def area_index(rows):
    """{지명: [(구, 동 또는 None, 거래 건수)]}. 예: '여의도' → [('영등포구', '여의도동', n)]"""
    count = {}
    for r in rows:
        count[(r["gu"], r["dong"])] = count.get((r["gu"], r["dong"]), 0) + 1
    idx = {}
    for (gu, dong), n in count.items():
        base = re.sub(r"\d+가$", "", dong)
        for k in {dong, base, re.sub(r"\d*동$", "", base)}:
            if len(k) >= 2 and k not in AREA_STOP:
                idx.setdefault(k, []).append((gu, dong, n))
    for k, v in AREA_ALIAS.items():
        gu, dong = v if isinstance(v, tuple) else (v, None)
        idx.setdefault(k, []).append((gu, dong, count.get((gu, dong), 0)))
    for gu in GU_SLUG:
        for k in {gu, gu[:-1]}:
            if len(k) >= 2 and k not in AREA_STOP:
                idx.setdefault(k, []).append((gu, None, 0))
    return idx


def _area_hits(text, idx):
    hits, taken = [], [False] * len(text)
    for k in sorted(idx, key=len, reverse=True):
        i = text.find(k)
        if i >= 0 and not any(taken[i:i + len(k)]):
            taken[i:i + len(k)] = [True] * len(k)
            hits.append((i, max(idx[k], key=lambda x: x[2])))
    return [h for _, h in sorted(hits)]


def areas_for(title, summary, idx, limit=2):
    """제목에 나온 지명을 먼저, 모자라면 요약에서. 같은 구는 한 번만."""
    found = {}
    for gu, dong, _ in _area_hits(title, idx) + _area_hits(summary or "", idx):
        if gu not in found:
            found[gu] = dong
        elif not found[gu] and dong:
            found[gu] = dong   # 같은 구면 동까지 알려 주는 쪽을 쓴다
    return list(found.items())[:limit]


def area_block(c, rows, idx):
    out = []
    for gu, dong in areas_for(c["title"], c.get("summary"), idx):
        g = [r for r in rows if r["gu"] == gu]
        d = [r for r in g if dong and r["dong"] == dong]
        line = []
        if len(d) >= 2:
            line.append(f'<li>{e(gu)} {e(dong)}: 최근 12개월 실거래 {len(d)}건, 토지 3.3㎡당 중위 {med([land_py(r) for r in d]):,.0f}만 원</li>')
        if g:
            line.append(f'<li>{e(gu)} 전체: 실거래 {len(g)}건, 토지 3.3㎡당 중위 {med([land_py(r) for r in g]):,.0f}만 원 · '
                        f'<a href="/seoul/{GU_SLUG[gu]}/">{e(gu)} 빌딩 시세 보기</a></li>')
        out += line
    if not out:
        return ""
    return (f'<section><h2>이 글 속 지역의 실거래 데이터</h2><ul>{"".join(out)}</ul>'
            '<p class="foot-note">출처: 국토교통부 상업업무용 부동산 매매 신고 자료 · 서울 건물 단위 거래 · 중위값</p></section>')


def column_page(c, cols, rows, idx):
    others = [x for x in cols if x.get("id") and x["id"] != c["id"]][:6]
    return (f'<article class="col-detail"><p><a href="/column/">빌딩러너 칼럼</a>{" · " + e(c.get("tag", "").strip("[] ")) if c.get("tag") else ""}</p>'
            f'<h1>{e(c["title"])}</h1><p>빌딩러너 · {e((c.get("date") or "")[:10])}</p>'
            + (f'<img src="{e(c["image"])}" alt="{e(c["title"])}" referrerpolicy="no-referrer">' if c.get("image") else "")
            + (f'<p>{e(c.get("summary"))}…</p>' if c.get("summary") else "")
            + f'<p><a href="{e(c["link"])}" rel="noopener noreferrer" target="_blank">네이버 블로그에서 전체 글 읽기</a></p></article>'
            + area_block(c, rows, idx)
            + (f'<section><h2>다른 칼럼</h2>{columns_list(others)}</section>' if others else ""))


# ---------------------------------------------------------------- 월간 거래 리포트 (/report/YYYY-MM/)
BANDS = [("10억 미만", 0, 100000), ("10억~50억", 100000, 500000), ("50억~100억", 500000, 1000000),
         ("100억~300억", 1000000, 3000000), ("300억 이상", 3000000, float("inf"))]


def month_key(r):
    return r["date"][:4] + r["date"][5:7]


def month_label(m):
    return f"{m[:4]}년 {int(m[4:])}월"


def month_slug(m):
    return f"{m[:4]}-{m[4:]}"


def month_settled(m, today):
    """신고 기한(계약 후 30일)이 지나 숫자가 거의 확정된 달인지: 다음 달 말일이 지났으면 확정."""
    y, mo = int(m[:4]), int(m[4:])
    y2, mo2 = (y, mo + 2) if mo <= 10 else (y + 1, mo - 10)
    return today >= dt.date(y2, mo2, 1)


def pct(a, b):
    return f"{(a - b) / b * 100:+.1f}%" if b else "-"


def kpi_html(label, value, unit, sub):
    return (f'<div class="kpi"><span class="kpi-l">{e(label)}</span><strong>{value}<em>{e(unit)}</em></strong>'
            f'<span class="kpi-s">{sub}</span><span class="kpi-src">국토교통부 실거래</span></div>')


def deals_notice(data):
    """실거래 수집이 36시간 넘게 멈췄으면 페이지에 알린다."""
    t = ((data.get("deals") or {}).get("lastOk") or "")
    try:
        last = dt.datetime.fromisoformat(t)
    except Exception:
        return ""
    if dt.datetime.now(KST) - last < dt.timedelta(hours=36):
        return ""
    return (f'<p class="deal-notice">국토교통부 실거래는 {last.month}월 {last.day}일 신고분까지 반영돼 있습니다. '
            '공공데이터포털 응답 오류로 그 뒤 신고분은 복구되는 대로 자동으로 채워집니다.</p>')


def monthly_page(m, months, rows, today):
    rs = [r for r in rows if month_key(r) == m]
    i = months.index(m)
    prev = months[i - 1] if i > 0 else None
    ps = [r for r in rows if prev and month_key(r) == prev]
    total, ptotal = sum(r["amount"] for r in rs), sum(r["amount"] for r in ps)
    settled = month_settled(m, today)
    status = ("확정치에 가까운 숫자입니다 (신고 기한이 지났습니다)." if settled else
              "잠정치입니다. 계약 후 30일 안에 신고되므로 이 달 거래는 앞으로 더 늘어납니다.")
    vs = f"전월 {len(ps)}건" if prev else "전월 자료 없음"
    kpis = (kpi_html("거래 건수", f"{len(rs):,}", "건", f'{e(vs)}{" · " + pct(len(rs), len(ps)) if prev else ""}')
            + kpi_html("거래금액 합계", f"{total / 10000:,.0f}", "억 원", f'{"전월 대비 " + pct(total, ptotal) if prev else ""}')
            + kpi_html("중위 거래금액", eok(med([r["amount"] for r in rs])), "억 원", "건물 단위 매매")
            + kpi_html("토지 3.3㎡당 중위", f"{med([land_py(r) for r in rs]):,.0f}", "만 원", "서울 전체"))
    band_rows = "".join(
        f'<tr><td>{e(n)}</td><td class="r hl">{sum(1 for r in rs if lo <= r["amount"] < hi)}</td>'
        f'<td class="r">{sum(1 for r in ps if lo <= r["amount"] < hi) if prev else "-"}</td>'
        f'<td class="r">{sum(r["amount"] for r in rs if lo <= r["amount"] < hi) / 10000:,.0f}</td></tr>' for n, lo, hi in BANDS)
    by = {}
    for r in rs:
        by.setdefault(r["gu"], []).append(r)
    gu_rows = "".join(
        f'<tr><td><a href="/seoul/{GU_SLUG.get(g, "")}/"><b>{e(g)}</b></a></td><td class="r hl">{len(v)}</td>'
        f'<td class="r">{sum(r["amount"] for r in v) / 10000:,.0f}</td><td class="r">{med([land_py(r) for r in v]):,.0f}</td></tr>'
        for g, v in sorted(by.items(), key=lambda kv: (-len(kv[1]), kv[0])))
    corp = sum(1 for r in rs if r.get("buyer") == "법인")
    indiv = sum(1 for r in rs if r.get("buyer") == "개인")
    top = sorted(rs, key=lambda r: -r["amount"])[:10]
    top_rows = "".join(
        f'<tr><td class="num">{e(r["date"])}</td><td><b>{e(r["gu"])} {e(r["dong"])}</b></td><td>{e(r.get("use") or "")}</td>'
        f'<td class="r"><b>{eok(r["amount"])}</b></td><td class="r hl">{land_py(r):,.0f}</td></tr>' for r in top)
    nav = " · ".join(f'<a href="/report/{month_slug(x)}/">{month_label(x)}</a>' if x != m else f"<b>{month_label(x)}</b>"
                     for x in reversed(months))
    sec = lambda t: f'<div class="sec-head"><h2>{e(t)}</h2></div>'
    note = '<p class="foot-note">출처: 국토교통부 상업업무용 부동산 매매 신고 자료 · 서울 25개 구 건물 단위(일반) 거래 · ' + share_note() + ' · 건물명과 지번은 공개되지 않습니다.</p>'
    return (f'<section class="cat-head"><div><h1>{month_label(m)} 서울 빌딩 매매 거래 리포트</h1>'
            f'<p>국토교통부 실거래 신고 자료로 집계한 {month_label(m)} 서울 빌딩(상업·업무용 건물) 매매 거래입니다. {e(status)}</p></div></section>'
            f'<section><div class="kpis four">{kpis}</div>{note}</section>'
            f'<section>{sec("금액대별 거래")}<div class="table-scroll"><table class="gustats"><thead><tr><th>금액대</th><th class="r">거래 건수</th>'
            f'<th class="r">전월</th><th class="r">거래금액 합계 (억 원)</th></tr></thead><tbody>{band_rows}</tbody></table></div></section>'
            f'<section>{sec("매수자")}<p>법인 {corp}건 · 개인 {indiv}건'
            f'{" · 기타·미상 " + str(len(rs) - corp - indiv) + "건" if len(rs) - corp - indiv else ""}</p></section>'
            f'<section>{sec("구별 거래")}<div class="table-scroll"><table class="gustats"><thead><tr><th>구</th><th class="r">거래 건수</th>'
            f'<th class="r">거래금액 합계 (억 원)</th><th class="r">토지 3.3㎡당 중위 (만 원)</th></tr></thead><tbody>{gu_rows}</tbody></table></div></section>'
            f'<section>{sec("금액 상위 거래")}<div class="table-scroll"><table class="deals"><thead><tr><th>계약일</th><th>위치</th><th>용도</th>'
            f'<th class="r">거래금액 (억 원)</th><th class="r">토지 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th></tr></thead><tbody>{top_rows}</tbody></table></div>{note}</section>'
            f'<section>{sec("다른 달 리포트")}<p>{nav}</p><p><a href="/deal/">서울 빌딩 실거래 검색 →</a></p>{SUBSCRIBE}</section>')


# ---------------------------------------------------------------- 주간 딜 시트 (/deal-sheet/)
def week_of(d: dt.date):
    y, w, _ = d.isocalendar()
    return f"{y}-w{w:02d}"


def week_range(slug):
    y, w = int(slug[:4]), int(slug[6:])
    mon = dt.date.fromisocalendar(y, w, 1)
    return mon, mon + dt.timedelta(days=6)


def week_label(slug):
    a, b = week_range(slug)
    return f"{a.year}년 {a.month}월 {a.day}일~{b.month}월 {b.day}일"


def sheet_rows(rows, start, end):
    """기간 안에 새로 공개된 거래. 조건이 모두 같은 줄은 하나로 묶고 n에 개수를 둔다."""
    grp = {}
    for r in rows:
        if r.get("seen") and start.isoformat() <= r["seen"] <= end.isoformat():
            k = (r["gu"], r["dong"], r["date"], r["amount"], r.get("landArea"), r.get("buildingArea"), r.get("use"))
            if k in grp:
                grp[k]["n"] += 1
            else:
                grp[k] = {**r, "n": 1}
    return sorted(grp.values(), key=lambda r: -r["amount"])


def rate_at(r, day):
    """금리 시계열에서 그날(또는 그 전 마지막 거래일) 값과 7일 전 값."""
    series = (r or {}).get("series") or []
    a = [x for x in series if x[0] <= day.strftime("%Y%m%d")]
    if not a or a[-1][0] < (day - dt.timedelta(days=6)).strftime("%Y%m%d"):
        return None
    # 비교 기준: 표시하는 값의 날짜에서 7일 전(그날 또는 그 전 마지막 값). weekly_post._rate 와 같은 정의
    d0 = (dt.datetime.strptime(a[-1][0], "%Y%m%d").date() - dt.timedelta(days=7)).strftime("%Y%m%d")
    b = [x for x in series if x[0] <= d0]
    if not b:
        return None
    return a[-1][1], round((a[-1][1] - b[-1][1]) * 100), a[-1][0]


def week_brief(w, rs, rows, data, areas, R, today):
    """주간 딜 시트 위쪽 요약: 이번 주 숫자 한눈에 + 구별 + 금리 + 공실률 높은 상권."""
    a_, b_ = week_range(w)
    pa, pb = a_ - dt.timedelta(days=7), a_ - dt.timedelta(days=1)
    n = sum(r["n"] for r in rs)
    pn = sum(r["n"] for r in sheet_rows(rows, pa, pb))
    ongoing = b_ >= today
    md = lambda d: f"{d.month}월 {d.day}일"
    last = min(b_, today)
    span = md(a_) if a_ == last else f"{md(a_)}~{md(last)}"
    first_seen = min((r["seen"] for r in rows if r.get("seen")), default=None)
    lines = []
    lead = (f"{span}{' (진행 중인 주)' if ongoing else ''}에 국토교통부 공개 자료에서 새로 확인된 서울 빌딩 매매는 <b>{n}건</b>입니다.")
    if first_seen and pa.isoformat() < first_seen:
        cmp_ = ""   # 앞 주는 공개일을 기록하기 전이라 비교하지 않는다
    elif pn and n >= 3 * pn:
        cmp_ = (f" 지난주({md(pa)}~{md(pb)}) {pn}건보다 크게 많지만, 공개 자료가 한꺼번에 반영된 영향일 수 있어 "
                "시장 거래량 변화로 보기는 어렵습니다.")
    else:
        cmp_ = f" 지난주({md(pa)}~{md(pb)})는 {pn}건이었습니다."
    lines.append(f"<p>{lead}{cmp_} 계약은 이보다 앞선 경우가 많습니다(계약 후 30일 안에 신고).</p>")
    if rs:
        top = rs[:3]
        lines.append("<ul>" + "".join(
            f'<li>{e(r["gu"])} {e(r["dong"])} {e(r.get("use") or "")} <b>{eok(r["amount"])}억 원</b>'
            + (f' · 토지 3.3㎡당 {land_py(r):,.0f}만 원' if r.get("landArea") else "") + (f' · {e(r["built"])}년 준공' if r.get("built") else "")
            + f' (계약 {e(r["date"])})' + (' <small>· 1,000억 원 이상: 여러 건물 일괄 거래일 수 있습니다</small>' if r["amount"] >= 10000000 else "")
            + '</li>' for r in top) + "</ul>")
    by = {}
    for r in rs:
        g = by.setdefault(r["gu"], [0, 0, 0])
        g[0] += r["n"]; g[1] += r["amount"] * r["n"]; g[2] = max(g[2], r["amount"])
    gu_tbl = ""
    if by:
        body = "".join(
            f'<tr><td><a href="/seoul/{GU_SLUG[g]}/"><b>{e(g)}</b></a></td><td class="r">{v[0]}</td><td class="r">{v[1] / 10000:,.1f}</td><td class="r">{eok(v[2])}</td></tr>'
            if g in GU_SLUG else f'<tr><td><b>{e(g)}</b></td><td class="r">{v[0]}</td><td class="r">{v[1] / 10000:,.1f}</td><td class="r">{eok(v[2])}</td></tr>'
            for g, v in sorted(by.items(), key=lambda kv: (-kv[1][0], -kv[1][1])))
        gu_tbl = (f'<div class="sec-head"><h2>구별 거래</h2></div><div class="table-scroll"><table class="gustats"><thead><tr><th>구</th>'
                  f'<th class="r">건수</th><th class="r">거래금액 합계 (억 원)</th><th class="r">최대 거래 (억 원)</th></tr></thead><tbody>{body}</tbody></table></div>')
    rates = data.get("rates") or {}
    rate_bits = []
    for k, nm in (("ktb3", "국고채 3년"), ("corp", "회사채 3년(AA-)")):
        x = rate_at(rates.get(k), min(b_, today))
        if x:
            v, bp, d = x
            rate_bits.append(f'{nm} <b>{v:.2f}%</b> ({"변동 없음" if bp == 0 else f"{bp:+d}bp"}, {int(d[4:6])}월 {int(d[6:])}일 기준, 7일 전 대비)')
    rate_html = (f'<p>금리: {" · ".join(rate_bits)}. <small>출처: 한국은행 ECOS</small></p>' if rate_bits else "")
    vac = sorted([(x["name"], x["mid"]["vac"]) for x in areas if (x.get("mid") or {}).get("vac") is not None], key=lambda t: -t[1])[:3]
    vac_html = (f'<p>공실률 높은 상권(중대형 상가, 한국부동산원 {e(R.get("label", ""))} 조사. 분기마다 발표되는 자료라 이번 주에 바뀐 숫자는 아닙니다): '
                + " · ".join(f'<a href="/area/{e(area_slug(nm))}/">{e(nm)}</a> {hup(v):.1f}%' for nm, v in vac) + "</p>") if vac else ""
    return (f'<section><div class="sec-head"><h2>이번 주 요약</h2></div>{"".join(lines)}{rate_html}{vac_html}</section>'
            + (f"<section>{gu_tbl}</section>" if gu_tbl else ""))


def deal_sheet(title, period, rs, weeks, current=None, brief="", span=None):
    sec = lambda t: f'<div class="sec-head"><h2>{e(t)}</h2></div>'
    note = ('<p class="foot-note">출처: 국토교통부 상업업무용 부동산 매매 신고 자료 · 서울 25개 구 건물 단위 거래(' + share_note() + ') · '
            '"공개일"은 CADENCE가 3시간마다 받는 자료에 이 거래가 처음 나타난 날입니다 (계약 후 30일 안에 신고). ×표시는 계약일·위치·금액·면적이 모두 같은 신고 건수입니다. 건물명과 지번은 공개되지 않습니다.</p>')
    if rs:
        total = sum(r["amount"] * r["n"] for r in rs)
        by = {}
        for r in rs:
            by[r["gu"]] = by.get(r["gu"], 0) + r["n"]
        kpis = (kpi_html("거래", f"{sum(r['n'] for r in rs):,}", "건", e(period))
                + kpi_html("거래금액 합계", f"{total / 10000:,.0f}", "억 원", "건물 단위 매매")
                + kpi_html("최대 거래", eok(rs[0]["amount"]), "억 원", f'{e(rs[0]["gu"])} {e(rs[0]["dong"])}')
                + kpi_html("가장 많은 구", e(max(by, key=by.get)), "", f"{max(by.values())}건"))
        trs = [
            f'<tr><td class="num">{e(r["seen"][5:].replace("-", ".") or "-")}</td><td class="num">{e(r["date"])}</td><td><b>{e(r["gu"])} {e(r["dong"])}</b>{f' <small>×{r["n"]}</small>' if r["n"] > 1 else ""}</td>'
            f'<td>{e(r.get("use") or "")}</td><td class="r">{r["landArea"] / PYEONG:,.1f}</td><td class="r">{r["buildingArea"] / PYEONG:,.1f}</td>'
            f'<td class="r">{e(r.get("built") or "-")}</td><td class="r"><b>{eok(r["amount"])}</b></td><td class="r hl">{land_py(r):,.0f}</td>'
            f'<td>{e(r.get("seller") or "-")}→{e(r.get("buyer") or "-")}</td></tr>' for r in rs]
        tbl = lambda x: ('<div class="table-scroll"><table class="deals"><thead><tr><th>공개일</th><th>계약일</th><th>위치</th><th>용도</th>'
                         '<th class="r">대지 (평)</th><th class="r">연면적 (평)</th><th class="r">준공</th><th class="r">거래금액 (억 원)</th>'
                         '<th class="r">토지 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th><th>매도→매수</th></tr></thead>'
                         f'<tbody>{"".join(x)}</tbody></table></div>')
        # 공개가 몰린 주는 150건이 넘어 휴대폰에서 끝이 없다: 큰 거래 30줄만 펼쳐 둔다
        if MEMBER_ON and span and len(trs) > 5:
            more, trs = lock("sheet", f"나머지 거래 {len(trs) - 5}줄", since=span[0].isoformat(), until=span[1].isoformat()), trs[:5]
        else:
            more = f'<details class="parcel-floors more-deals"><summary>나머지 거래 {len(trs) - 30}줄</summary>{tbl(trs[30:])}</details>' if len(trs) > 30 else ""
        main = (f'<section><div class="kpis four">{kpis}</div></section>'
                f'<section>{sec("거래 목록 (금액 순)")}{tbl(trs[:30])}{more}{note}</section>')
    else:
        main = (f'<section><p class="empty">이 기간에 새로 확인된 거래가 없습니다. CADENCE는 2026년 11월 말부터 국토교통부 자료에 거래가 처음 나타난 날(공개일)을 기록하고 있습니다.</p>{note}</section>')
    nav = " · ".join(f'<a href="/deal-sheet/{w}/">{week_label(w)}</a>' if w != current else f"<b>{week_label(w)}</b>" for w in weeks)
    return (f'<section class="cat-head"><div><h1>{e(title)}</h1>'
            f'<p>{e(period)} 국토교통부 실거래 자료의 서울 빌딩 매매 거래입니다.</p></div></section>'
            + brief
            + main
            + (f'<section>{sec("지난 딜 시트")}<p>{nav}</p></section>' if weeks else "")
            + f'<section><p><a href="/deal/">서울 빌딩 실거래 검색 →</a> · <a href="/report/">월간 거래 리포트 →</a></p>{SUBSCRIBE}</section>')


def rss_feed(items, built):
    def item(t, link, desc, date):
        return (f"<item><title>{e(t)}</title><link>{e(SITE + link if link.startswith('/') else link)}</link>"
                f"<guid>{e(SITE + link if link.startswith('/') else link)}</guid><description>{e(desc)}</description>"
                f"<pubDate>{date.strftime('%a, %d %b %Y %H:%M:%S +0900')}</pubDate></item>")
    body = "".join(item(*x) for x in sorted(items, key=lambda x: x[3], reverse=True)[:60])
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
            f'<title>CADENCE · 서울 빌딩 시세·실거래</title><link>{SITE}/</link>'
            f'<atom:link href="{SITE}/feed.xml" rel="self" type="application/rss+xml"/>'
            '<description>서울 빌딩 월간 거래 리포트, 주간 딜 시트, 빌딩러너 칼럼</description><language>ko</language>'
            f"<lastBuildDate>{built.strftime('%a, %d %b %Y %H:%M:%S +0900')}</lastBuildDate>{body}</channel></rss>\n")


# 건물주 세금·공시 캘린더 (index.html의 OWNER_CAL과 같은 내용)
OWNER_CAL = [
    (1, "부가가치세 2기 확정신고·납부", "1월 25일까지", "전년 7~12월 임대료분. 간이과세자는 전년 1년분"),
    (3, "법인세 신고·납부", "3월 31일까지", "빌딩을 법인으로 보유한 경우 (12월 결산 법인)"),
    (4, "부가가치세 1기 예정", "4월 25일까지", "법인은 1~3월분 예정신고. 개인 일반과세자는 직전기 세액의 절반을 고지서로 납부(소액은 고지 안 함)"),
    (5, "종합소득세 신고·납부", "5월 31일까지", "개인 임대소득. 성실신고확인 대상은 6월 30일까지"),
    (5, "개별공시지가 결정·공시", "5월 31일까지", "1월 1일 기준 땅값. 보유세 계산의 기준이 되며, 이의신청은 공시일부터 30일 안에"),
    (6, "재산세·종합부동산세 과세기준일", "6월 1일", "이날 소유자에게 그해 보유세가 나옵니다. 6월 1일에 잔금을 치르면 매수인 부담"),
    (7, "재산세(건물분) 납부", "7월 16일~31일", "6월 1일 소유자 기준"),
    (7, "부가가치세 1기 확정신고·납부", "7월 25일까지", "1~6월 임대료분"),
    (9, "재산세(토지분) 납부", "9월 16일~30일", "6월 1일 소유자 기준"),
    (10, "부가가치세 2기 예정", "10월 25일까지", "법인은 7~9월분 예정신고. 개인 일반과세자는 직전기 세액의 절반을 고지서로 납부(소액은 고지 안 함)"),
    (12, "종합부동산세 납부", "12월 1일~15일", "상가·빌딩 부속토지는 공시지가 합계 80억 원 초과 시 (별도합산)"),
]


# ---------------------------------------------------------------- 빌딩러너 인덱스 (/insight/)
KKOMA = 500000   # 꼬마빌딩: 거래금액 50억 원 미만 (만 원)


def spark_svg(vals, w=320, h=64):
    vals = [v for v in vals if v]
    if len(vals) < 2:
        return ""
    lo, hi = min(vals), max(vals)
    span = (hi - lo) or 1
    x = lambda i: i / (len(vals) - 1) * (w - 4) + 2
    y = lambda v: h - 4 - (v - lo) / span * (h - 8)
    d = "".join(f'{"L" if i else "M"}{x(i):.1f},{y(v):.1f}' for i, v in enumerate(vals))
    return (f'<svg class="spark" viewBox="0 0 {w} {h}" preserveAspectRatio="none" aria-hidden="true">'
            f'<path class="area" d="{d}L{x(len(vals) - 1):.1f},{h}L{x(0):.1f},{h}Z"/><path class="ln" d="{d}" vector-effect="non-scaling-stroke"/>'
            f'<circle class="end" cx="{x(len(vals) - 1):.1f}" cy="{y(vals[-1]):.1f}" r="2.5"/></svg>')


def compute_insight(data):
    """인덱스 숫자를 한곳에서 계산한다 (인덱스 페이지와 홈 카드가 같이 씀)."""
    hist = (data.get("deals") or {}).get("history") or {}
    rows, months = hist.get("rows", []), hist.get("months", [])
    if not rows or len(months) < 6:
        return None
    by_m = {m: [r for r in rows if month_key(r) == m] for m in months}
    kk = [r for r in rows if r["amount"] < KKOMA]
    monthly = [{"m": m, "n": len(by_m[m]), "kn": sum(1 for r in by_m[m] if r["amount"] < KKOMA),
                "kland": round(med([land_py(r) for r in by_m[m] if r["amount"] < KKOMA])),
                "kgfa": round(med([gfa_py(r) for r in by_m[m] if r["amount"] < KKOMA])),
                "corp": round(sum(1 for r in by_m[m] if r.get("buyer") == "법인") / len(by_m[m]) * 100) if by_m[m] else 0}
               for m in months]
    # 이번 달은 신고가 거의 안 쌓였으므로 빼고, 지난달까지 3개월 vs 그 전 3개월
    w3, wp3 = months[-4:-1], months[-7:-4]
    last3 = [r for m in w3 for r in by_m[m] if r["amount"] < KKOMA]
    prev3 = [r for m in wp3 for r in by_m[m] if r["amount"] < KKOMA]
    k3, kp3 = med([land_py(r) for r in last3]), med([land_py(r) for r in prev3])
    flows = {}
    for r in rows:
        if r.get("seller") in ("개인", "법인") and r.get("buyer") in ("개인", "법인"):
            k = f'{r["seller"]}→{r["buyer"]}'
            flows[k] = flows.get(k, 0) + 1
    zones = []
    for z in sorted({r.get("zone") or "" for r in rows}):
        zr = [r for r in rows if (r.get("zone") or "") == z]
        if z and len(zr) >= 10:
            zones.append({"zone": z, "n": len(zr), "land": round(med([land_py(r) for r in zr])),
                          "gfa": round(med([gfa_py(r) for r in zr])), "amt": round(med([r["amount"] for r in zr]))})
    zones.sort(key=lambda z: -z["land"])
    dong = {}
    for r in rows:
        dong.setdefault((r["gu"], r["dong"]), []).append(r)
    dongs = [{"gu": g, "dong": d, "n": len(v), "land": round(med([land_py(r) for r in v]))} for (g, d), v in dong.items() if len(v) >= 5]
    rate = ((data.get("rates") or {}).get("loan_sme") or {})
    rate_by_m = {m: v for m, v in rate.get("series", [])}
    return {
        "months": months, "monthly": monthly, "n": len(rows), "kn": len(kk),
        "k3": round(k3), "kp3": round(kp3), "w3": f"{int(w3[0][4:])}~{int(w3[-1][4:])}월", "wp3": f"{int(wp3[0][4:])}~{int(wp3[-1][4:])}월", "k3chg": round((k3 - kp3) / kp3 * 100, 1) if kp3 else None,
        "corpBuy": round(sum(1 for r in rows if r.get("buyer") == "법인") / len(rows) * 100),
        "indivSell": round(sum(1 for r in rows if r.get("seller") == "개인") / len(rows) * 100),
        "flows": flows, "zones": zones,
        "topLand": sorted(dongs, key=lambda x: -x["land"])[:10],
        "topCount": sorted(dongs, key=lambda x: (-x["n"], -x["land"]))[:10],
        "rates": [{"m": m, "rate": rate_by_m.get(m), "n": len(by_m[m])} for m in months],
        "rateName": rate.get("name", ""), "rateLast": rate.get("value"), "rateDate": rate.get("date", ""),
        "rateYearAgo": rate_by_m.get(f"{int(rate.get('date', '000000')[:4]) - 1}{rate.get('date', '000000')[4:]}") if rate.get("date") else None,
    }


def insight_sentences(ins):
    if not ins:
        return []
    s = [f'최근 12개월 서울에서 신고된 빌딩 매매 {ins["n"]:,}건 중 {ins["kn"]:,}건({round(ins["kn"] / ins["n"] * 100)}%)이 50억 원 미만 꼬마빌딩이었습니다.']
    if ins["flows"]:
        top = max(ins["flows"], key=ins["flows"].get)
        s.append(f'매수자의 {ins["corpBuy"]}%는 법인, 매도자의 {ins["indivSell"]}%는 개인이었고, 가장 많은 거래 조합은 {top} {ins["flows"][top]:,}건입니다.')
    if ins["k3chg"] is not None:
        s.append(f'꼬마빌딩 토지 3.3㎡당 중위값은 {ins["w3"]} {ins["k3"]:,}만 원으로 {ins["wp3"]}보다 {abs(ins["k3chg"]):.1f}% '
                 f'{"올랐습니다" if ins["k3chg"] > 0 else "내렸습니다" if ins["k3chg"] < 0 else "같았습니다"} (10월 이후는 잠정치).'.replace("10월", f'{int(ins["months"][-2][4:])}월'))
    if ins["rateLast"] and ins["rateYearAgo"]:
        d = ins["rateLast"] - ins["rateYearAgo"]
        s.append(f'{ins["rateName"]}(신규 취급)는 {int(ins["rateDate"][4:])}월 {ins["rateLast"]:.2f}%로 1년 전보다 {abs(d):.2f}%p '
                 f'{"높습니다" if d > 0 else "낮습니다" if d < 0 else "같습니다"}.')
    return s


def insight_page(ins):
    sec = lambda f, t, sub="": f'<div class="sec-head"><h2><span class="fl">{f}</span>{e(t)}</h2>{sub}</div>'
    src = '<p class="foot-note">출처: 국토교통부 상업업무용 부동산 매매 신고 자료 · 서울 25개 구 건물 단위 거래(' + share_note() + ') · 최근 12개월 · CADENCE 계산 · 모두 중위값 · 계약 후 30일 안에 신고되므로 최근 두 달은 잠정치입니다.</p>'
    head_ = ('<section class="cat-head"><div><h1>빌딩러너 인덱스</h1>'
             '<p>국토교통부 실거래 원자료로 CADENCE가 직접 계산하는 서울 빌딩 지표입니다. 꼬마빌딩 평당가, 누가 사고 누가 파는지, 용도지역별 시세처럼 건물주가 궁금한 숫자를 3시간마다 다시 계산합니다.</p></div></section>')
    if not ins:
        return head_ + '<section><p class="empty">실거래 자료가 쌓이면 지표가 나타납니다.</p></section>'
    summary = "".join(f"<li>{e(x)}</li>" for x in insight_sentences(ins))
    mo = ins["monthly"]
    krows = "".join(f'<tr><td>{month_label(x["m"])}</td><td class="r">{x["kn"]}</td><td class="r hl">{x["kland"]:,}</td><td class="r">{x["kgfa"]:,}</td><td class="r">{x["n"]}</td></tr>'
                    for x in reversed(mo))
    chg = ins["k3chg"]
    kcard = (f'<div class="ix-card"><span class="kpi-l">꼬마빌딩 토지 3.3㎡당 ({ins["w3"]} 중위)</span><strong>{ins["k3"]:,}<em>만 원</em></strong>'
             f'<span class="kpi-s">{ins["wp3"] + " 대비 " + f"{chg:+.1f}%" if chg is not None else ""}</span>{spark_svg([x["kland"] for x in mo])}'
             f'<span class="kpi-src">월별 중위값 12개월 · 50억 원 미만 거래</span></div>')
    f = ins["flows"]; tot = sum(f.values()) or 1
    cell = lambda k: f'<td class="r"><b>{f.get(k, 0):,}</b><small> {round(f.get(k, 0) / tot * 100)}%</small></td>'
    flow = (f'<div class="table-scroll"><table class="gustats ix-flow"><thead><tr><th>매도 ↓ / 매수 →</th><th class="r">개인이 삼</th><th class="r">법인이 삼</th></tr></thead>'
            f'<tbody><tr><td>개인이 팖</td>{cell("개인→개인")}{cell("개인→법인")}</tr><tr><td>법인이 팖</td>{cell("법인→개인")}{cell("법인→법인")}</tr></tbody></table></div>'
            f'<p class="foot-note">개인·법인이 아닌 거래(공공기관·기타)는 뺐습니다. 월별 법인 매수 비중: '
            + " · ".join(f'{int(x["m"][4:])}월 {x["corp"]}%' for x in mo[-6:]) + '</p>')
    zrows = "".join(f'<tr><td><b>{e(z["zone"])}</b></td><td class="r hl">{z["land"]:,}</td><td class="r">{z["gfa"]:,}</td><td class="r">{eok(z["amt"])}</td><td class="r">{z["n"]}</td></tr>' for z in ins["zones"])
    drow = lambda xs: "".join(f'<tr><td>{i + 1}</td><td><a href="/seoul/{GU_SLUG.get(x["gu"], "")}/"><b>{e(x["gu"])} {e(x["dong"])}</b></a></td><td class="r hl">{x["land"]:,}</td><td class="r">{x["n"]}</td></tr>' for i, x in enumerate(xs))
    rrows = "".join(f'<tr><td>{month_label(x["m"])}</td><td class="r">{f"{x["rate"]:.2f}%" if x["rate"] else "-"}</td><td class="r hl">{x["n"]}</td></tr>' for x in reversed(ins["rates"]))
    return (head_
            + f'<section>{sec("요약", "이번 주 숫자로 본 서울 빌딩 시장")}<ul class="ix-summary">{summary}</ul>{src}</section>'
            + f'<section>{sec("01", "꼬마빌딩 평당가")}<div class="ix-split">{kcard}<div class="table-scroll"><table class="gustats"><thead><tr><th>월</th><th class="r">꼬마빌딩 거래</th>'
              f'<th class="r">토지 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th><th class="r">연면적 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th><th class="r">전체 거래</th></tr></thead><tbody>{krows}</tbody></table></div></div>'
              '<p class="foot-note">꼬마빌딩은 거래금액 50억 원 미만 건물 단위 매매로 정의했습니다. 평당가 변화는 그 기간에 거래된 건물들의 중위값 비교라, 거래된 건물의 위치·크기가 달라지면 오르내릴 수 있습니다. 같은 건물 값이 그만큼 변했다는 뜻은 아닙니다.</p></section>'
            + f'<section>{sec("02", "누가 팔고, 누가 사나")}{flow}</section>'
            + f'<section>{sec("03", "용도지역별 평당가")}<div class="table-scroll"><table class="gustats"><thead><tr><th>용도지역</th><th class="r">토지 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th>'
              f'<th class="r">연면적 <span class="nb">3.3㎡당</span> <span class="nb">(만 원)</span></th><th class="r">중위 거래금액 <span class="nb">(억 원)</span></th><th class="r">거래 건수</th></tr></thead><tbody>{zrows}</tbody></table></div>'
              '<p class="foot-note">같은 구라도 용도지역에 따라 지을 수 있는 건물 규모(용적률)가 달라 땅값 차이가 큽니다. 내 땅의 용도지역은 '
              '<a href="https://www.eum.go.kr" target="_blank" rel="noopener noreferrer">토지이음 ↗</a>에서 지번으로 확인할 수 있습니다. 거래 10건 이상인 용도지역만 표시합니다.</p></section>'
            + f'<section>{sec("04", "동별 순위")}<div class="data"><div class="panel"><h3>토지 평당가 높은 동</h3><div class="table-scroll"><table class="mini"><thead><tr><th>#</th><th>동</th><th class="r">토지 <span class="nb">3.3㎡당</span></th><th class="r">건수</th></tr></thead><tbody>{drow(ins["topLand"])}</tbody></table></div></div>'
              f'<div class="panel"><h3>거래 많은 동</h3><div class="table-scroll"><table class="mini"><thead><tr><th>#</th><th>동</th><th class="r">토지 <span class="nb">3.3㎡당</span></th><th class="r">건수</th></tr></thead><tbody>{drow(ins["topCount"])}</tbody></table></div></div></div>'
              '<p class="foot-note">최근 12개월 거래 5건 이상인 동 · 토지 3.3㎡당 단위 만 원 · 큰 거래 한두 건에 순위가 바뀔 수 있습니다</p></section>'
            + f'<section>{sec("05", "금리와 거래량")}<div class="table-scroll"><table class="gustats"><thead><tr><th>월</th><th class="r">{e(ins["rateName"] or "대출 금리")} (신규)</th><th class="r">서울 빌딩 거래 건수</th></tr></thead><tbody>{rrows}</tbody></table></div>'
              '<p class="foot-note">금리: 한국은행 경제통계시스템(ECOS), 월별 신규 취급액 기준 · 거래: 국토교통부 실거래 (최근 두 달 잠정)</p>'
              f'<p><a href="/report/">월간 거래 리포트 →</a> · <a href="/lookup/">내 건물 시세 비교 →</a></p>{SUBSCRIBE}</section>')


# ---------------------------------------------------------------- 소개 (/about/)
ABOUT_FAQ = [
    ("CADENCE 정보는 무료인가요?", "네, 모두 무료입니다. 구별 시세, 최근 거래, 뉴스·리포트·계산기는 로그인 없이 볼 수 있고, 실거래 전체 목록과 동별 평당가, 비슷한 건물 비교 등은 " + LOGIN_BY + " 계정이나 직접 만든 아이디로 로그인하면 볼 수 있습니다."),
    ("숫자는 어디서 오나요?", "국토교통부 상업업무용 부동산 매매 신고 자료, 한국은행 경제통계시스템(ECOS), 한국부동산원 상업용부동산 임대동향조사(보도 기사 기준), 각 언론사 기사입니다. 실거래와 금리는 3시간마다, 기관 통계는 분기마다 반영합니다."),
    ("여기 나온 평당가로 내 건물 값을 알 수 있나요?", "아닙니다. 국토교통부 공개 자료에는 지번과 건물명이 없고, 평당가는 위치·연식·용도가 섞인 중위값입니다. 시세 비교 자료일 뿐 감정평가나 매매 가능 가격이 아닙니다."),
    ("의뢰하면 내 건물 정보가 공개되나요?", "아닙니다. 의뢰서는 사이트에 게시되지 않고 빌딩러너의 업무용 노션(Notion)에만 저장됩니다. 상담 종료 후 1년 동안 보관하며, 요청하면 바로 삭제합니다."),
    ("매도 의뢰에 왜 정확한 지번이 필요한가요?", "등기부와 건축물대장으로 건물을 정확히 확인하기 위해서입니다. 같은 동에도 비슷한 건물이 많아 지번 없이는 검토가 어렵습니다."),
    ("거래가 진행되면 비용이 드나요?", "의뢰와 상담은 무료입니다. 실제 거래가 진행되면 등록된 개업공인중개사가 중개하며, 중개보수는 공인중개사법 시행규칙에 따라 거래금액의 0.9% 이내에서 협의합니다(중개사무소가 일반과세자면 부가세 별도)."),
]


def about_page():
    sec = lambda f, t: f'<div class="sec-head"><h2>{f"<span class=fl>{f}</span>" if f else ""}{e(t)}</h2></div>'
    who = [
        ("건물주", "보유 중인 빌딩의 시세와 세금·이자가 궁금한 분", [
            ("내 건물 공시지가·건축물대장 한 번에", "/lookup/", "지번 주소 한 줄 → 공시지가 10년 추이 · 대장 · 비슷한 건물 실거래"),
            ("우리 상권 공실률과 임대료", "/area/", "한국부동산원 상권별 페이지 · 분기 리포트"),
            ("우리 구·동 평당가와 최근 거래", "/price/", "구별·동별 평당가"),
            ("이번 달 세금 일정과 대출 이자", "/guide/#owner-cal", "세금·공시 일정 · 대출금별 월 이자"),
            ("임대료 인상 한도·갱신요구권 기준", "/guide/", "상가임대차법 정리와 계산기")]),
        ("예비 건물주 · 매수 검토", "빌딩을 처음 사려고 알아보는 분", [
            ("예산대별로 얼마나 거래되나", "/report/", "월간 리포트의 금액대별 거래"),
            ("어느 동이 비싸고, 어디서 많이 거래되나", "/insight/", "빌딩러너 인덱스 · 동별 순위"),
            ("살 때 드는 세금과 대출 한도", "/guide/#calc-yield", "취득세 4.6% · RTI 1.5배 최대 대출 · 금리 오를 때 수익률"),
            ("상권별 공실률 비교", "/price/#rent", "중대형·소규모 상가·오피스, 1층 공실률"),
            ("이번 주 새로 공개된 거래", "/deal-sheet/", "주간 딜 시트"),
            ("조건에 맞는 건물 찾기", "/buy/", "매수 의뢰 (지역·예산만 남기면 됩니다)")]),
        ("매도 검토", "보유 빌딩을 팔지 고민 중인 분", [
            ("우리 동네에서 최근 얼마에 팔렸나", "/lookup/", "비슷한 연식·규모 건물 실거래와 평당가 범위"),
            ("누가 사고 있나 (개인·법인)", "/insight/", "매수·매도 주체 통계"),
            ("시장 분위기 (거래량·금리)", "/report/", "월간 리포트 · 금리와 거래량"),
            ("팔 때 챙길 것 (부가세·포괄양수도·과세기준일)", "/guide/", "건물주 가이드"),
            ("매도 상담", "/sell/", "지번과 희망가만 남기면 됩니다")]),
        ("빌딩 컨설턴트 · 자산관리", "고객 건물 자료를 정리해 보내는 분", [
            ("고객 건물 공공 자료를 한 화면에서", "/lookup/", "건축물대장 · 공시지가 10년 · 용도지역 · 비슷한 건물 실거래(로그인)"),
            ("후보 건물 2~3곳 나란히 비교", "/lookup/", "최근 조회한 3곳을 한 표로 (로그인)"),
            ("고객에게 보내기", "/lookup/", "결과 링크 · 인쇄·PDF · 엑셀(CSV, 로그인)"),
            ("미팅 전 상권 확인", "/area/", "서울 상권별 공실률·임대료"),
            ("중개소 개업 전 동네 확인", "/brokers/", "동네별 경쟁강도, 예상 월매출·세대수(로그인)"),
            ("이번 주 새로 확인된 거래", "/deal-sheet/", "주간 딜 시트")]),
    ]
    cards = "".join(
        f'<article class="who"><h3>{e(t)}</h3><p>{e(sub)}</p><ul>'
        + "".join(f'<li><a href="{h}"><b>{e(q)}</b><small>{e(how)}</small></a></li>' for q, h, how in items)
        + "</ul></article>" for t, sub, items in who)
    data = [
        ("국토교통부 상업업무용 부동산 매매 신고 자료", f"서울 25개 구 건물 단위 매매({share_note()}), 최근 12개월", "3시간마다"),
        ("한국은행 경제통계시스템(ECOS)", "기준금리, 국고채·회사채, CD, 은행 기업·중소기업대출 금리", "3시간마다 (대출 금리는 월별 발표)"),
        ("한국부동산원 상업용부동산 임대동향조사 (R-ONE Open API)", "서울 상권별 오피스·상가 공실률, 임대료, 임대가격지수", "매일 확인 · 분기 발표 시 반영"),
        ("국토교통부 건축HUB 건축물대장", "지번 조회: 연면적·층수·사용승인·용적률·층별 용도", "조회할 때마다 (하루 캐시)"),
        ("서울 열린데이터광장 개별공시지가", "지번 조회: 최근 10년 개별공시지가", "조회할 때마다 (하루 캐시)"),
        ("서울 열린데이터광장 중개업소·주택 실거래·상주인구", "중개소 개업 분석: 동네별 중개소 수, 주택 거래, 세대수", brokers_asof() + "수시 갱신"),
        ("민간 리서치 (알스퀘어·JLL·CBRE)", "서울 오피스 공실률·거래액 (보도 기사 기준)", "분기마다"),
        ("언론사 기사", "상업용 부동산 뉴스 (제목·출처·원문 링크만)", "3시간마다"),
        ("빌딩러너 네이버 블로그", "칼럼 (요약과 원문 링크)", "3시간마다"),
    ]
    data_rows = "".join(f"<tr><td><b>{e(a)}</b></td><td>{e(b)}</td><td>{e(c)}</td></tr>" for a, b, c in data)
    faq = "".join(f"<div><dt>{e(q)}</dt><dd>{e(a)}</dd></div>" for q, a in ABOUT_FAQ)
    return (
        '<section class="cat-head"><div><h1>CADENCE 소개</h1>'
        '<p>CADENCE는 빌딩러너가 만드는 서울 빌딩 데이터 매거진입니다. 공개된 실거래·금리·통계를 모아 건물주와 예비 건물주, 빌딩 컨설턴트가 바로 쓸 수 있게 정리하고, '
        '모든 숫자에 출처를 붙입니다.</p></div></section>'
        f'<section>{sec("", "이런 분이, 이렇게 쓰세요")}<div class="who-grid">{cards}</div></section>'
        f'<section>{sec("", "숫자는 이렇게 만듭니다")}<div class="table-scroll"><table class="gustats wrap"><thead><tr><th>출처</th><th>무엇</th><th>반영 주기</th></tr></thead>'
        f'<tbody>{data_rows}</tbody></table></div>'
        '<ul class="principles">'
        '<li><b>계산 방식을 밝힙니다.</b> 평당가는 거래금액 ÷ 면적(평), 대표값은 중위값입니다. 용어는 <a href="/guide/#glossary">용어 풀이</a>에 근거와 함께 정리했습니다.</li>'
        '<li><b>한계를 함께 적습니다.</b> 국토교통부 공개 자료에는 지번·건물명이 없고, 계약 후 30일 안에 신고되므로 최근 두 달은 잠정치입니다.</li>'
        '<li><b>확인한 것만 씁니다.</b> 법령·기관 발표·기사 원문으로 확인한 내용만 싣고, 확인 날짜를 표시합니다. 만든 기사나 지어낸 숫자는 없습니다.</li>'
        '<li><b>틀린 곳은 고칩니다.</b> 잘못된 숫자나 문구를 발견하면 <a href="/inquiry/">문의</a>로 알려 주세요.'
        + (' 2026년 12월부터 건물의 일부 지분만 판 거래를 실거래 집계에서 뺍니다. 그전에 보신 거래 건수·평당가와 다를 수 있습니다.' if SHARE_OUT else '') + '</li>'
        '</ul></section>'
        f'<section id="process">{sec("", "의뢰하면 이렇게 진행됩니다")}<ol class="steps-line">'
        '<li><b>의뢰 남기기</b><span>매도는 지번과 희망가, 매수는 지역과 예산. 1분이면 됩니다.</span></li>'
        '<li><b>빌딩러너 연락</b><span>남긴 연락처로 조건을 자세히 여쭙니다.</span></li>'
        '<li><b>시세·입지 검토</b><span>같은 동·구 실거래와 시장 자료로 검토합니다.</span></li>'
        '<li><b>개업공인중개사 연결</b><span>거래가 필요하면 등록된 개업공인중개사(협업 법인)가 중개를 진행합니다.</span></li>'
        '</ol>'
        '<p class="foot-note">개인정보: 이름·연락처·의뢰 내용만 받으며, 상담과 회신에만 씁니다. 의뢰서는 빌딩러너의 업무용 노션(Notion)에 저장됩니다. 상담 종료 후 1년 동안 보관하고 요청하면 바로 삭제합니다. 의뢰 내용은 사이트에 공개되지 않습니다. '
        '방문 통계를 위해 Google Analytics(쿠키)와 브라우저별 무작위 번호(오늘 방문·지금 접속 표시용)를 씁니다. 이름·연락처 같은 개인 정보는 여기에 담기지 않습니다. '
        '임대차 만료일·최근 조회한 건물·일정 선택은 이 기기 브라우저에만 저장됩니다(지번은 조회할 때만 조회 서버로 전송됩니다). 자세한 내용은 <a href="/privacy/">개인정보 처리방침</a>에 있습니다.</p></section>'
        f'<section>{sec("", "CADENCE가 하지 않는 것")}<ul class="principles no">'
        '<li>특정 매물을 광고하거나 알선하지 않습니다.</li>'
        '<li>감정평가를 하지 않습니다. 시세 비교 자료는 감정가나 매매 가능 가격이 아닙니다.</li>'
        '<li>투자를 권유하거나 수익을 보장하지 않습니다.</li>'
        '<li>세무·법률 자문을 대신하지 않습니다. 기준 정리는 일반적인 내용이며, 개별 상황은 세무사·변호사와 확인하세요.</li>'
        '</ul></section>'
        f'<section>{sec("", "빌딩러너")}<p class="about-runner">서울 곳곳을 직접 달리며 상권과 빌딩을 기록합니다. '
        '네이버 블로그 칼럼 상당수는 아침 러닝 코스에서 본 거리에서 시작하고, CADENCE는 그 기록을 공개 데이터로 뒷받침합니다.</p>'
        '<p><a href="https://blog.naver.com/morrison119" target="_blank" rel="noopener noreferrer">네이버 블로그 ↗</a> · '
        '<a href="https://www.youtube.com/@building_runner_official" target="_blank" rel="noopener noreferrer">유튜브 ↗</a> · '
        '<a href="https://www.threads.net/@building_runner" target="_blank" rel="noopener noreferrer">스레드 ↗</a> · '
        '<a href="https://cafe.daangn.com/geonmulju-doego" target="_blank" rel="noopener noreferrer">당근 카페 ↗</a> · '
        f'<a href="{KAKAO}" target="_blank" rel="noopener noreferrer">카카오톡 채널 ↗</a></p></section>'
        f'<section>{sec("", "자주 묻는 질문")}<dl class="glossary faq">{faq}</dl></section>'
        '<section class="cta" aria-label="매도·매수 의뢰"><div><span class="eyebrow">빌딩러너 매도·매수 의뢰</span><h2>빌딩을 팔거나 사려고 하시나요?</h2>'
        '<p>위치와 조건을 남겨 주시면 빌딩러너가 시세를 검토해 연락드립니다.</p></div>'
        '<div class="cta-btns"><a class="cta-btn primary" href="/sell/"><b>매도 의뢰</b><span>건물을 팔고 싶어요</span></a>'
        '<a class="cta-btn" href="/buy/"><b>매수 의뢰</b><span>건물을 찾고 있어요</span></a></div></section>')


def gu_links():
    return "<nav class=\"gu-chips\">" + "".join(f'<a href="/seoul/{v}/">{e(k)} 빌딩 시세</a>' for k, v in GU_SLUG.items()) + "</nav>"


def market_board(market):
    out = []
    for g in market.get("groups", []):
        items = "".join(f"<dt>{e(i['label'])}</dt><dd>{e(i['value'])}</dd>" for i in g["items"])
        links = "".join(f'<li><a href="{e(l["url"])}" rel="noopener noreferrer" target="_blank">{e(l["title"])}</a></li>' for l in g["links"])
        out.append(f'<article class="mb"><header><b>{e(g["source"])}</b><span>{e(g["kind"])}</span></header><dl>{items}</dl><ul class="mb-links">{links}</ul></article>')
    return f'<div class="board-grid">{"".join(out)}</div><p class="foot-note">{e(market.get("quarter"))} 기준 · {e(market.get("note"))}</p>'


def prerender(slug, name, desc, data, guide, market, gu=None):
    news = data.get("news", [])
    rows = ((data.get("deals") or {}).get("history") or {}).get("rows", [])
    cols = data.get("columns", [])
    if gu:
        rs = [r for r in rows if r["gu"] == gu]
        by = {}
        for r in rs:
            by.setdefault(r["dong"], []).append(r)
        dong = sorted(((d, med([land_py(r) for r in v]), len(v)) for d, v in by.items() if len(v) >= 2), key=lambda x: -x[1])
        dong_rows = "".join(f"<tr><td>{e(d)}</td><td>{l:,.0f}만 원</td><td>{n}</td></tr>" for d, l, n in dong)
        return (f'<section class="cat-head"><div><p class="crumb"><a href="/price/">서울 빌딩 시세</a> › {e(gu)}</p><h1>{e(gu)} 빌딩 시세·실거래가</h1>'
                f'<p>{e(desc)}</p></div></section>'
                + (f'<section><h2>{e(gu)} 빌딩 평당가 요약</h2><ul><li>토지 3.3㎡당 중위값: {med([land_py(r) for r in rs]):,.0f}만 원</li>'
                   f'<li>연면적 3.3㎡당 중위값: {med([gfa_py(r) for r in rs]):,.0f}만 원</li><li>중위 거래금액: {eok(med([r["amount"] for r in rs]))}억 원</li>'
                   f'<li>거래 건수: {len(rs)}건</li></ul></section>' if rs else "")
                + (f'<section><h2>{e(gu)} 동별 평당가</h2><div class="table-scroll"><table class="gustats"><thead><tr><th>동</th><th>토지 <span class="nb">3.3㎡당</span></th><th>거래 건수</th></tr></thead><tbody>{dong_rows}</tbody></table></div></section>' if dong_rows and not MEMBER_ON else "")
                + gu_sales_section(gu)
                + (f'<section><h2>{e(gu)} 최근 실거래</h2>{deals_table(rs, 3 if MEMBER_ON else 20)}{lock("gu", f"{gu} 동별 평당가와 실거래 전체 목록") if MEMBER_ON else ""}</section>' if rs else "")
                + f'<section><h2>다른 구 시세</h2>{gu_links()}</section>')
    if slug == "home":
        top = ((data.get("deals") or {}).get("top") or [None])[0]
        land = med([land_py(r) for r in rows]) if rows else 0
        lead = ('<section class="hero"><div class="hero-head"><h1>' + e(HOME_H1) + '</h1>'
                f'<p>{e(desc)}</p></div><ul>'
                + (f"<li>서울 빌딩 토지 3.3㎡당 중위값 {land / 10000:,.2f}억 원 (국토교통부 실거래 {len(rows)}건)</li>" if land else "")
                + (f'<li>최근 두 달 최대 거래: 서울 {e(top["gu"])} {e(top["dong"])} {e(top.get("use"))} {eok(top["amount"])}억 원 ({e(top["date"])})</li>' if top else "")
                + "</ul></section>")
        months_ = ((data.get("deals") or {}).get("history") or {}).get("months", [])
        quick = ('<section><h2>바로 가기</h2><ul>'
                 '<li><a href="/lookup/">내 건물 시세 비교: 같은 동·구 빌딩 실거래와 평당가</a></li>'
                 '<li><a href="/deal-sheet/">이번 주 서울 빌딩 딜 시트: 새로 공개된 매매 거래</a></li>'
                 + "".join(f'<li><a href="/report/{month_slug(m)}/">{month_label(m)} 서울 빌딩 매매 거래 리포트</a></li>' for m in reversed(months_[-3:]))
                 + '</ul></section>')
        return (lead + quick
                + (f'<section><h2>최신 상업용 부동산 뉴스</h2>{news_list(news, 12)}</section>' if news else "")
                + (f'<section><h2>서울 구별 빌딩 평당가</h2>{gu_table(rows)}</section>' if rows else "")
                + f'<section><h2>구별 빌딩 시세 바로 보기</h2>{gu_links()}</section>'
                + (f'<section><h2>빌딩러너 칼럼</h2>{columns_list(cols, 5)}</section>' if cols else "")
                + f'<section><h2>기관별 시장 지표</h2>{market_board(market)}</section>')
    if slug == "price":
        R, areas = area_list(data)
        area_rows_ = "".join(
            f'<tr><td><a href="/area/{e(area_slug(x["name"]))}/">{e(x["name"])}</a></td><td>{e(", ".join(x["groups"]))}</td>'
            f'<td>{fnum((x.get("mid") or {}).get("vac"))}</td><td>{fnum((x.get("mid") or {}).get("rent"))}</td><td>{fnum((x.get("office") or {}).get("vac"))}</td></tr>'
            for x in areas)
        by = {}
        for r in rows:
            by.setdefault((r["gu"], r["dong"]), []).append(r)
        dongs = sorted(((g, d, med([land_py(r) for r in v]), len(v)) for (g, d), v in by.items() if len(v) >= 5), key=lambda x: -x[2])[:20]
        dong_rows = "".join(f'<tr><td>{e(g)} {e(d)}</td><td>{l:,.0f}만 원</td><td>{n}건</td></tr>' for g, d, l, n in dongs)
        return (cat_head(slug)
                + (f'<section><h2>구별 빌딩 평당가</h2>{gu_table(rows)}</section>' if rows else "")
                + (f'<section><h2>토지 평당가 높은 동 (거래 5건 이상)</h2><div class="table-scroll"><table class="gustats"><thead><tr><th>동</th><th>토지 3.3㎡당 중위</th><th>거래</th></tr></thead>'
                   f'<tbody>{dong_rows}</tbody></table></div></section>' if dong_rows and not MEMBER_ON else "")
                + (f'<section id="rent"><h2>서울 상권별 공실률·임대료 ({e(R.get("label", ""))}, 한국부동산원)</h2><div class="table-scroll"><table class="gustats">'
                   f'<thead><tr><th>상권</th><th>권역</th><th>중대형 상가 공실률 (%)</th><th>임대료 (천원/㎡)</th><th>오피스 공실률 (%)</th></tr></thead><tbody>{area_rows_}</tbody></table></div></section>' if area_rows_ else "")
                + f'<section><h2>구별 상세</h2>{gu_links()}</section>')
    if slug == "deal":
        return (cat_head(slug) + (deals_table(rows, PUB_DEALS if MEMBER_ON else 30) + (lock("deal", "서울 실거래 전체 목록과 검색") if MEMBER_ON else "") if rows else "")
                + news_list([n for n in news if n.get("section") == "deal"], 20))
    if slug == "report":
        rates = data.get("rates", {})
        rate_items = "".join(f'<li>{e(r["name"])}: {r["value"]}{e(r.get("unit"))} ({e(r.get("date"))})</li>' for r in rates.values())
        return (cat_head(slug) + f'<section><h2>기관별 시장 지표</h2>{market_board(market)}</section>'
                + (f'<section><h2>금리·환율·은행 대출 금리</h2><ul>{rate_items}</ul><p class="foot-note">출처: 한국은행 경제통계시스템(ECOS)</p></section>' if rates else "")
                + news_list([n for n in news if n.get("section") in ("market", "players")], 20))
    if slug == "policy":
        facts = "".join(
            f'<article class="fact"><h3>{e(f["q"])}</h3><p class="fact-a">{e(f["a"])}</p><p>{e(f["d"])}</p>'
            f'<p class="fact-src">근거: {e(f.get("law") or f.get("src"))}</p></article>' for f in guide.get("facts", []))
        cal = "".join(f"<li>{m}월 · {e(t)} ({e(w)}): {e(d)}</li>" for m, t, w, d in OWNER_CAL)
        return (cat_head(slug) + f'<section><h2>세금·공시 일정</h2><ul>{cal}</ul></section>' + f'<section><h2>자주 묻는 기준</h2><div class="facts">{facts}</div>'
                f'<p class="foot-note">{e(guide.get("checked"))} 기준으로 법령과 공개 자료를 확인해 정리했습니다.</p></section>'
                + news_list([n for n in news if n.get("section") == "policy"], 20))
    if slug == "news":
        return cat_head(slug) + news_list(news, 60)
    if slug == "column":
        return cat_head(slug) + columns_list(cols)
    if slug == "dealsheet" and deals_notice(data):
        return deals_notice(data) + prerender("dealsheet", name, desc, {**data, "deals": {**data["deals"], "lastOk": ""}}, guide, market)
    if slug == "dealsheet":
        today = dt.datetime.now(KST).date()
        start = today - dt.timedelta(days=6)
        weeks = sorted({week_of(dt.date.fromisoformat(r["seen"])) for r in rows if r.get("seen")}, reverse=True)[:12]
        rs = sheet_rows(rows, start, today)
        if rs:
            return deal_sheet("이번 주 서울 빌딩 딜 시트", f"최근 7일({start.month}월 {start.day}일~{today.month}월 {today.day}일)", rs, weeks, span=(start, today))
        # 공개일 기록이 쌓이기 전: 최근 14일 안에 계약된 거래로 대신 보여 준다 (공개일 칸은 '-')
        c = (today - dt.timedelta(days=13)).strftime("%Y.%m.%d")
        recent = [{**r, "seen": r.get("seen") or "-"} for r in rows if r["date"] >= c]
        grp = {}
        for r in recent:
            k = (r["gu"], r["dong"], r["date"], r["amount"], r.get("landArea"), r.get("buildingArea"), r.get("use"))
            grp[k] = {**r, "n": grp[k]["n"] + 1} if k in grp else {**r, "n": 1}
        return deal_sheet("이번 주 서울 빌딩 딜 시트", f"최근 14일 안에 계약된 거래({(today - dt.timedelta(days=13)).month}월 {(today - dt.timedelta(days=13)).day}일~)",
                          sorted(grp.values(), key=lambda r: -r["amount"]), weeks)
    if slug == "insight":
        return insight_page(compute_insight(data))
    if slug == "about":
        return about_page()
    if slug == "privacy":
        return privacy_page()
    if slug == "brokers":
        return brokers_page()
    if slug == "lookup":
        R, areas = area_list(data)
        top = sorted([x for x in areas if (x.get("mid") or {}).get("vac") is not None], key=lambda x: -x["mid"]["vac"])[:10]
        rent_rows = "".join(f'<tr><td><a href="/area/{e(area_slug(x["name"]))}/">{e(x["name"])}</a></td><td>{fnum(x["mid"]["vac"])}%</td>'
                            f'<td>{fnum(x["mid"].get("rent"))}천원/㎡</td></tr>' for x in top)
        return (head("내 건물 시세 비교", desc)
                + '<section><h2>지번 하나로 확인하는 것</h2><ul>'
                  '<li><b>개별공시지가</b>: 서울시 개별공시지가 정보로 최근 10년 ㎡당·3.3㎡당 공시지가와 5년 변화율을 보여 줍니다.</li>'
                  '<li><b>건축물대장</b>: 국토교통부 건축HUB 자료로 연면적·대지면적·건축면적, 지상·지하 층수, 사용승인 연도, 건폐율·용적률, 구조, 승강기·주차 대수, 층별 용도를 보여 줍니다.</li>'
                  '<li><b>주변 상권 공실률·임대료</b>: 한국부동산원 상업용부동산 임대동향조사의 상권별 공실률, ㎡당 임대료, 1층 공실률, 임대가격지수 변화를 붙입니다.</li>'
                  '<li><b>비슷한 건물 실거래 (로그인)</b>: 같은 동(거래가 적으면 같은 구)에서 준공 연도 ±10년, 연면적 0.5~2배인 빌딩의 최근 12개월 매매 실거래와 토지·연면적 3.3㎡당 중위값을 보여 줍니다.</li>'
                  '</ul><p>조회 방법: "강남구 역삼동 737", "마포구 서교동 395-166"처럼 구·동·지번(본번-부번)을 넣습니다. 산 지번은 "산 12"처럼 넣습니다. 도로명 주소는 지번으로 바꿔 넣어 주세요. '
                  '결과 주소를 복사해 보내면 같은 결과가 열립니다. 모든 숫자는 공공 자료 그대로이며 감정가나 매매 가능 가격이 아닙니다.</p></section>'
                + (f'<section><h2>서울 빌딩 시세 요약 (국토교통부 실거래)</h2>{gu_table(rows, 10)}</section>' if rows else "")
                + (f'<section><h2>공실률 높은 서울 상권 ({e(R.get("label", ""))}, 중대형 상가)</h2><div class="table-scroll"><table class="gustats">'
                   f'<thead><tr><th>상권</th><th>공실률</th><th>임대료</th></tr></thead><tbody>{rent_rows}</tbody></table></div></section>' if rent_rows else "")
                + f'<section><h2>구별 빌딩 시세</h2>{gu_links()}</section>')
    return head(name, desc)


# ---------------------------------------------------------------- 상권 페이지 (/area/<상권>/) — 한국부동산원 임대동향 + 주변 실거래
# 상권 → 실거래를 볼 구·동. 한국부동산원은 상권 경계를 공개하지 않으므로 상권 위치를 기준으로 CADENCE가 정한 범위입니다.
AREA_GEO = {
    "강남대로": ("강남구", ["역삼동"], "서초구", ["서초동"]), "교대역": ("서초구", ["서초동"]), "남부터미널": ("서초구", ["서초동"]),
    "논현역": ("강남구", ["논현동"]), "도산대로": ("강남구", ["신사동", "논현동"]), "방배역/내방역": ("서초구", ["방배동"]),
    "서래마을": ("서초구", ["반포동"]), "신사역": ("강남구", ["신사동"]), "압구정": ("강남구", ["압구정동", "신사동"]),
    "양재말죽거리": ("서초구", ["양재동"]), "양재역": ("서초구", ["양재동"]), "청담": ("강남구", ["청담동"]),
    "테헤란로": ("강남구", ["역삼동", "삼성동", "대치동"]), "학동/강남구청역": ("강남구", ["논현동", "삼성동"]),
    "논현/도산대로": ("강남구", ["논현동", "신사동"]),
    "가락시장": ("송파구", ["가락동"]), "건대입구": ("광진구", ["화양동", "자양동"]), "경희대": ("동대문구", ["회기동"]),
    "구로디지털단지역": ("구로구", ["구로동"]), "구의역": ("광진구", ["구의동"]), "군자": ("광진구", ["군자동", "중곡동"]),
    "까치산역": ("강서구", ["화곡동"]), "낙성대": ("관악구", ["봉천동"]), "노량진": ("동작구", ["노량진동"]),
    "독산/시흥": ("금천구", ["독산동", "시흥동"]), "뚝섬": ("성동구", ["성수동"]), "목동": ("양천구", ["목동"]),
    "미아사거리": ("강북구", ["미아동"]), "불광역": ("은평구", ["불광동"]), "사당": ("동작구", ["사당동"]),
    "상계역": ("노원구", ["상계동"]), "상봉역": ("중랑구", ["상봉동"]), "서울대입구역": ("관악구", ["봉천동"]),
    "성신여대": ("성북구", ["동선동", "돈암동"]), "수유": ("강북구", ["수유동"]), "숙명여대": ("용산구", ["청파동", "갈월동"]),
    "신림역": ("관악구", ["신림동"]), "쌍문역": ("도봉구", ["쌍문동"]), "약수역": ("중구", ["신당동"]),
    "연신내": ("은평구", ["갈현동", "대조동"]), "오류동역": ("구로구", ["오류동"]), "왕십리": ("성동구", ["행당동", "하왕십리동"]),
    "용산역": ("용산구", ["한강로"]), "이태원": ("용산구", ["이태원동", "한남동"]), "잠실/송파": ("송파구", ["잠실동", "신천동", "송파동"]),
    "잠실새내역": ("송파구", ["잠실동"]), "장안동": ("동대문구", ["장안동"]), "천호": ("강동구", ["천호동"]),
    "청량리": ("동대문구", ["청량리동", "전농동"]), "혜화동": ("종로구", ["명륜", "동숭동", "혜화동"]), "화곡": ("강서구", ["화곡동"]),
    "광화문": ("종로구", ["세종로", "신문로", "당주동", "내수동"]), "남대문": ("중구", ["남대문로", "남창동", "봉래동"]),
    "동대문": ("중구", ["을지로6가", "을지로7가", "광희동"]), "명동": ("중구", ["명동", "충무로1가", "남산동"]),
    "방산시장": ("중구", ["주교동", "방산동", "을지로5가"]), "북촌": ("종로구", ["가회동", "삼청동", "계동", "원서동"]),
    "서촌": ("종로구", ["통인동", "체부동", "누하동", "필운동", "효자동"]), "시청": ("중구", ["태평로", "무교동", "다동", "서소문동"]),
    "을지로": ("중구", ["을지로", "수표동", "저동", "초동"]), "종로": ("종로구", ["종로", "관철동", "관수동", "인사동"]),
    "충무로": ("중구", ["충무로", "필동", "예장동"]), "시청/서울역": ("중구", ["태평로", "남대문로5가", "봉래동"]),
    "공덕역": ("마포구", ["공덕동", "아현동", "도화동"]), "당산역": ("영등포구", ["당산동"]), "동교/연남": ("마포구", ["동교동", "연남동"]),
    "망원역": ("마포구", ["망원동"]), "신촌/이대": ("서대문구", ["창천동", "대현동"]), "영등포역": ("영등포구", ["영등포동"]),
    "홍대/합정": ("마포구", ["서교동", "합정동"]), "여의도": ("영등포구", ["여의도동"]), "성수": ("성동구", ["성수동"]),
    "발산/염창": ("강서구", ["내발산동", "외발산동", "염창동"]), "영등포/당산": ("영등포구", ["영등포동", "당산동"]),
}
AREA_OFFICE_ALIAS = {"교대": "교대역"}
AREA_SKIP = {"기타", "강남기타", "도심기타"}
RENT_TYPE_NAMES = (("mid", "중대형 상가"), ("small", "소규모 상가"), ("office", "오피스"))


def area_slug(name):
    return name.replace("/", "-")


def area_list(data):
    """상권 이름별로 상가·오피스 자료를 합친다."""
    R = data.get("rent") or {}
    by = {}
    for a in R.get("areas", []):
        if a.get("level") != 2 or a["name"] in AREA_SKIP:
            continue
        name = AREA_OFFICE_ALIAS.get(a["name"], a["name"]) if "office" in a else a["name"]
        x = by.setdefault(name, {"name": name, "groups": []})
        x["groups"].append(a["path"].split(">")[1])
        for k in ("mid", "small", "office", "f1"):
            if k in a:
                x[k] = a[k]
    return R, sorted(by.values(), key=lambda x: x["name"])


def area_rows(name, rows):
    """상권 주변 실거래: 정해 둔 동 → 없으면 구."""
    geo = AREA_GEO.get(name)
    if not geo:
        return [], ""
    pairs = list(zip(geo[0::2], geo[1::2]))
    rs = [r for r in rows if any(r["gu"] == g and any(r["dong"].startswith(d) for d in ds) for g, ds in pairs)]
    label = " · ".join(f"{g} {', '.join(ds)}" for g, ds in pairs)
    if len(rs) >= 3:
        return rs, label
    gus = [g for g, _ in pairs]
    return [r for r in rows if r["gu"] in gus], " · ".join(gus) + " 전체 (상권 주변 동의 거래가 적어 구 전체)"


def area_numbers(data, rows):
    """부동판 동네 페이지가 읽는 data/areas.json: 동네 이름 → 구별 거래·평당가·상권 공실률."""
    # 부동판 shared/constants.ts 의 areaFromAddress 와 같은 이름 규칙 (성수동2가 → 성수동, 을지로3가 → 을지로)
    norm = lambda d: re.sub(r"\d+동$", "동", re.sub(r"\d+가$", "", d))
    R, areas = area_list(data)
    out = {}
    at = lambda gu, dong: out.setdefault(norm(dong), {}).setdefault(gu, {"gu": gu, "rows": [], "rent": []})
    for r in rows:
        at(r["gu"], r["dong"])["rows"].append(r)
    for a in areas:
        rent = {k: {"vac": hup(a[k]["vac"]), "rent": a[k].get("rent")} for k in ("mid", "small", "office") if (a.get(k) or {}).get("vac") is not None}
        geo = AREA_GEO.get(a["name"], ())
        for gu, dongs in zip(geo[0::2], geo[1::2]):
            for name in {norm(d) for d in dongs}:
                if rent:
                    at(gu, name)["rent"].append({"name": a["name"], **rent})
    for gus in out.values():
        for x in gus.values():
            rs = sorted(x.pop("rows"), key=lambda r: r["date"], reverse=True)
            x["n"] = len(rs)
            lands = [v for v in map(land_py, rs) if v]
            x["land"] = round(med(lands)) if len(lands) >= 3 else None   # 1~2건의 중위값은 시세로 오해된다
            x["recent"] = [{"date": r["date"], "dong": r["dong"], "use": r["use"], "land": r["landArea"], "floor": r["buildingArea"], "amount": r["amount"]} for r in rs[:3]]
    return {"asOf": (data["deals"].get("lastOk") or "")[:10], "months": data["deals"]["history"]["months"], "shareOut": SHARE_OUT, "rentLabel": R.get("label", ""),
            "areas": {k: sorted(v.values(), key=lambda x: -x["n"]) for k, v in out.items()}}


def hup(v, d=1):
    """사사오입(4.25 → 4.3). 파이썬 기본 반올림은 4.25를 4.2로 내려 화면(JS)과 0.1 어긋난다."""
    from decimal import Decimal, ROUND_HALF_UP
    return float(Decimal(str(v)).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP))


def fnum(v, d=1):
    return "-" if v is None else f"{hup(v, d):,.{d}f}"


def fsign(v):
    return "-" if v is None else f"{v:+.2f}%"


# ===== 서울시 상권분석서비스 행정동 추정매출 (data/dongsales.json). index.html 의 admMatch 와 같은 규칙 =====
ADM_SKIP = {"관악구": ["신림동", "봉천동", "남현동"], "중구": ["을지로1가", "을지로2가"], "동작구": ["상도1동"]}
_DONGSALES = None


def dongsales():
    global _DONGSALES
    if _DONGSALES is None:
        try:
            _DONGSALES = json.loads((ROOT / "data" / "dongsales.json").read_text(encoding="utf-8"))
        except Exception:
            _DONGSALES = {"gu": {}}
    return _DONGSALES


def adm_match(gu, dong):
    lst = (dongsales().get("gu") or {}).get(gu) or []
    stem = re.sub(r"\d+$", "", re.sub(r"동$", "", re.sub(r"\d+가$", "", dong or "")))
    norm = lambda n: re.sub(r"가$", "", re.sub(r"동$", "", re.sub(r"[\d·.,]", "", n)))
    if not stem or dong in ADM_SKIP.get(gu, []):
        return []
    hit = [x for x in lst if norm(x["n"]) == stem or (len(stem) >= 2 and norm(x["n"]).startswith(stem)) or (len(norm(x["n"])) >= 2 and stem.startswith(norm(x["n"])))]
    m = re.search(r"(\d+)가$", dong)
    k = m.group(1) if m else None
    ga = lambda n: [t for t in re.split(r"[·.]", (re.search(r"([\d·.]+)가", n) or [None, ""])[1]) if t]
    by_num = [x for x in hit if k and k in ga(x["n"])]
    if k and any(ga(x["n"]) for x in hit):
        return by_num
    return by_num or hit


def q_label(s):
    s = str(s or "")
    return f"{s[:4]}년 {s[4:]}분기" if s else ""


def _trim(v, d):
    # index.html fmt()(Intl)처럼 .5 는 올린다. f-string 반올림은 짝수 쪽이라 미리 그린 화면과 숫자가 달라진다
    t = f"{Decimal(str(v)).quantize(Decimal(1).scaleb(-d), ROUND_HALF_UP):,f}"
    return t.rstrip("0").rstrip(".") if "." in t else t


def pct_s(v, d=1):   # index.html fmt() 와 같은 표기(끝자리 0은 지운다)
    return "-" if v is None else f"{_trim(v, d)}%"


def sgn1(v):
    return "-" if v is None else f"{'+' if v >= 0 else '-'}{_trim(abs(v), 1)}%"


def man_won(v):   # index.html manWon·eokWon 과 같은 표기
    return "-" if v is None else (f"{_trim(v / 10000, 1)}억 원" if v >= 10000 else f"{v:,}만 원")


def eok_won(v):
    return "-" if v is None else f"{_trim(v, 0 if v >= 100 else 1)}억 원"


def sales_table(items, with_gu=False):
    head = ("<thead><tr>" + ("<th>구</th>" if with_gu else "") + '<th>행정동</th><th class="r">점포당 월평균 추정 매출</th><th class="r">동 전체 월평균 추정 매출</th><th class="r">구 안 매출 비중</th><th class="r">전년 같은 분기 대비</th>'
            '<th class="r">주말 매출 비중</th><th>매출 많은 업종</th></tr></thead>')
    body = "".join(
        "<tr>" + (f"<td>{e(g)}</td>" if with_gu else "") + f"<td>{e(x['n'])}</td>"
        f"<td class=\"r\">{man_won(x.get('avg'))}</td><td class=\"r\">{eok_won(x.get('amt'))}</td>"
        f"<td class=\"r\">{pct_s(x.get('share'))}</td><td class=\"r\">{sgn1(x.get('yoy'))}</td><td class=\"r\">{pct_s(x.get('wk'), 0)}</td>"
        f"<td>{e(' · '.join(f'{n} {v:.0f}%' for n, v, *_ in (x.get('top') or [])[:2]))}</td></tr>"
        for g, x in items)
    return f'<div class="table-scroll"><table class="gustats">{head}<tbody>{body}</tbody></table></div>'


def sales_note():
    D = dongsales()
    return (f'<p class="foot-note">출처: 서울시 상권분석서비스 추정매출-행정동({e(q_label(D.get("quarter")))}, 전년 비교 {e(q_label(D.get("yoyQuarter")))}). '
            "카드 결제 자료 등을 바탕으로 서울시가 추정한 값이라 실제 매출과 다릅니다. 금액은 분기 추정 매출을 3으로 나눈 월평균이고, 점포당 금액은 매출이 잡히는 업종의 점포 수(프랜차이즈 포함)로 나눈 단순 평균이라 개별 점포의 매출이 아닙니다. 도매시장이나 대형 점포가 있는 동은 점포당 평균이 크게 나옵니다. "
            "매출 많은 업종의 %는 그 행정동 추정 매출 안에서의 비중입니다. 전년 대비가 100%를 넘는 동은 점포 변화나 추정 방식의 영향일 수 있습니다. "
            "행정동은 법정동(실거래·지번의 동)과 경계가 다릅니다.</p>")


def gu_sales_section(gu):
    lst = sorted((dongsales().get("gu") or {}).get(gu) or [], key=lambda x: -(x.get("share") or 0))
    if not lst:
        return ""
    return (f'<section><h2>{e(gu)} 행정동별 상가 추정 매출</h2>{sales_table([(gu, x) for x in lst])}{sales_note()}</section>')


def area_sales_section(name):
    geo = AREA_GEO.get(name)
    if not geo:
        return ""
    seen, items = set(), []
    for g, ds in zip(geo[0::2], geo[1::2]):
        for d in ds:
            for x in adm_match(g, d):
                if (g, x["n"]) not in seen:
                    seen.add((g, x["n"]))
                    items.append((g, x))
    if not items:
        return ""
    return (f'<section><div class="sec-head"><h2>{e(name)} 주변 상가 추정 매출</h2><span class="foot-note" style="margin:0">{e(q_label(dongsales().get("quarter")))}</span></div>'
            f'{sales_table(items, with_gu=True)}{sales_note()}'
            '<p class="foot-note">주변 동은 실거래와 같은 기준(상권 위치로 CADENCE가 정한 법정동)을 행정동 이름에 맞춘 것입니다. 구 안 매출 비중은 그 행정동이 속한 구 전체 매출에서 차지하는 비율입니다.</p></section>')


def area_page(x, all_areas, R, rows):
    name, label = x["name"], R.get("label", "")
    seoul = next((a for a in R.get("areas", []) if a.get("path") == "서울"), {})
    unit = (R.get("units") or {}).get("rent", "천원/㎡")
    to_py = (lambda v: v * 3.3058 / 10) if "천원" in unit else (lambda v: None)
    cards = []
    for k, tn in RENT_TYPE_NAMES:
        d = x.get(k)
        if not d:
            continue
        S = seoul.get(k) or {}
        peers = [a[k]["vac"] for a in all_areas if a.get(k) and a[k].get("vac") is not None]
        rank_txt = ""
        if d.get("vac") is not None and peers:
            hi_ = sum(1 for v in peers if v > d["vac"]) + 1
            lo_ = sum(1 for v in peers if v < d["vac"]) + 1
            tie = sum(1 for v in peers if v == d["vac"]) > 1
            if d["vac"] == 0:
                rank_txt = f" · 표본 건물 공실 없음 (서울 {len(peers)}곳 중 {sum(1 for v in peers if v == 0)}곳)"
            elif hi_ <= lo_:
                rank_txt = f" · 서울 {len(peers)}곳 중 공실률 높은 순 {hi_}위{' (공동)' if tie else ''}"
            else:
                rank_txt = f" · 서울 {len(peers)}곳 중 공실률 낮은 순 {lo_}위{' (공동)' if tie else ''}"
        hp = d.get("hist", [])
        hist = [v for _, v in hp]
        qlab = lambda p_: f"{p_[2:4]}년 {int(p_[4:])}Q"
        cards.append(
            f'<div class="panel"><h3>{e(tn)}</h3><div class="kpis four">'
            + kpi_area("공실률", fnum(d.get("vac")), "%", f"서울 평균 {fnum(S.get('vac'))}%" + rank_txt)
            + kpi_area("임대료 (월)", fnum(d.get("rent")), unit, (f"3.3㎡당 약 {to_py(d['rent']):,.1f}만 원 · " if d.get("rent") and to_py(d["rent"]) else "") + f"서울 평균 {fnum(S.get('rent'))}")
            + kpi_area("임대가격지수 전분기 대비", fsign(d.get("idxQ")), "", f"서울 {fsign(S.get('idxQ'))}")
            + kpi_area("1년 전 대비", fsign(d.get("idxY")), "", f"서울 {fsign(S.get('idxY'))}")
            + '</div>'
            + (f'<div class="area-spark"><span>임대가격지수 {qlab(hp[0][0])} {hist[0]:.1f} → {qlab(hp[-1][0])} {hist[-1]:.1f}'
               f' ({(hist[-1] / hist[0] - 1) * 100:+.1f}%)</span>{spark_svg(hist)}</div>' if len(hist) >= 3 else "")
            + '</div>')
    f1 = (x.get("f1") or {}).get("vac")
    f1_line = (f'<p>일반 상가 <b>1층 공실률 {fnum(f1)}%</b> (서울 평균 {fnum((seoul.get("f1") or {}).get("vac"))}%).</p>' if f1 is not None else "")
    rs, geo_label = area_rows(name, rows)
    deal_html = ""
    if rs:
        lands = [land_py(r) for r in rs]
        deal_html = (f'<section><div class="sec-head"><h2>{e(name)} 주변 빌딩 실거래</h2></div>'
                     f'<p>범위: {e(geo_label)} · 최근 12개월 {len(rs)}건 · 토지 3.3㎡당 중위 <b>{med(lands):,.0f}만 원</b> · 중위 거래금액 {eok(med([r["amount"] for r in rs]))}억 원</p>'
                     f'{deals_table(rs, 3 if MEMBER_ON else 15)}{lock("area", f"{name} 주변 실거래 전체 목록", area=name) if MEMBER_ON else ""}<p class="foot-note">실거래 범위는 한국부동산원 상권 경계가 공개되지 않아 상권 위치를 기준으로 CADENCE가 정한 구·동입니다. '
                     '출처: 국토교통부 상업업무용 부동산 매매 신고 자료.</p></section>')
    group = x["groups"][0] if x["groups"] else ""
    sibs = [a for a in all_areas if a["name"] != name and group in a["groups"]]
    sib_html = " · ".join(f'<a href="/area/{e(area_slug(a["name"]))}/">{e(a["name"])}</a>' for a in sibs)
    summary = []
    for k, tn in RENT_TYPE_NAMES:
        d = x.get(k)
        if d and d.get("vac") is not None:
            summary.append(f"{tn} 공실률 {fnum(d['vac'])}%" + (f", 임대료 ㎡당 월 {fnum(d.get('rent'))}{unit.replace('/㎡', '')}" if d.get("rent") else ""))
    return (f'<section class="cat-head"><div><p class="crumb"><a href="/price/#rent">서울 상권별 공실률·임대료</a> › {e(name)}</p>'
            f'<h1>{e(name)} 상권 공실률·임대료 ({e(label)})</h1>'
            f'<p>한국부동산원 상업용부동산 임대동향조사 {e(label)} 기준 서울 {e(name)} 상권: {e(" · ".join(summary))}. 주변 빌딩 실거래와 함께 봅니다.</p></div></section>'
            f'<section><div class="sec-head"><h2>{e(name)} 공실률·임대료</h2></div>{"".join(cards)}{f1_line}'
            f'<p class="foot-note">출처: 한국부동산원 상업용부동산 임대동향조사({e(label)}, R-ONE). 공실률·임대료는 표본 건물 조사값이며 개별 건물과 다릅니다. '
            '임대가격지수 변동률은 같은 시계열 지수로 계산했습니다. 2026년 3분기부터 표본이 개편돼 공실률·임대료는 이전 분기와 직접 비교하지 않습니다. '
            '분기 자료가 새로 나오면 자동으로 바뀝니다.</p></section>'
            + deal_html
            + area_sales_section(name)
            + (f'<section><div class="sec-head"><h2>같은 권역 다른 상권</h2></div><p>{sib_html}</p></section>' if sib_html else "")
            + f'<section><p><a href="/price/#rent">서울 상권 전체 비교 →</a> · <a href="/area/">상권 목록 →</a> · <a href="/lookup/">내 건물 공시지가·건축물대장 조회 →</a></p>{SUBSCRIBE}</section>')


def kpi_area(label, value, unit, sub):
    return (f'<div class="kpi"><span class="kpi-l">{e(label)}</span><strong>{value}<em>{e(unit)}</em></strong>'
            f'<span class="kpi-s">{e(sub)}</span><span class="kpi-src">한국부동산원</span></div>')


def area_index_page(areas, R):
    rows = "".join(
        f'<tr><td><a href="/area/{e(area_slug(x["name"]))}/"><b>{e(x["name"])}</b></a></td><td>{e(", ".join(x["groups"]))}</td>'
        f'<td class="r">{fnum((x.get("mid") or {}).get("vac"))}</td><td class="r">{fnum((x.get("small") or {}).get("vac"))}</td>'
        f'<td class="r">{fnum((x.get("office") or {}).get("vac"))}</td><td class="r">{fnum((x.get("f1") or {}).get("vac"))}</td></tr>' for x in areas)
    return (f'<section class="cat-head"><div><h1>서울 상권별 공실률·임대료 ({e(R.get("label", ""))})</h1>'
            f'<p>한국부동산원 상업용부동산 임대동향조사로 본 서울 {len(areas)}개 상권의 공실률·임대료·임대가격지수. 상권을 누르면 주변 빌딩 실거래와 함께 볼 수 있습니다.</p></div></section>'
            f'<section><div class="table-scroll"><table class="gustats"><thead><tr><th>상권</th><th>권역</th><th class="r">중대형 상가 공실률 (%)</th>'
            f'<th class="r">소규모 상가 (%)</th><th class="r">오피스 (%)</th><th class="r">1층 (%)</th></tr></thead><tbody>{rows}</tbody></table></div>'
            f'<p class="foot-note">출처: 한국부동산원 상업용부동산 임대동향조사({e(R.get("label", ""))}, R-ONE). 표본 건물 조사값이며 개별 건물과 다릅니다.</p>'
            f'<p><a href="/price/#rent">상권 비교 표 (정렬) →</a></p></section>')


# ---------------------------------------------------------------- 중개소 개업 분석 (/brokers/) — 자료는 scripts/make_brokers.py, 지도·검색은 index.html bindBrokers
def brokers_asof():
    try:
        return json.loads((ROOT / "data" / "brokers.json").read_text(encoding="utf-8"))["asOf"].replace("-", ".") + " 기준 · "
    except Exception:
        return ""


def brokers_tops(B):
    ranked = [x for x in B["d"] if x["lv"]]

    def table(cap_, rows_):
        return (f'<div class="panel"><h3>{cap_}</h3><div class="table-scroll"><table class="mini"><thead><tr><th>동</th><th class="r">1곳당 세대</th><th class="r">예상 월매출</th></tr></thead><tbody>'
                + "".join(f'<tr><td><a href="/brokers/?dong={x["c"]}" data-c="{x["c"]}">{e(x["gu"])} {e(x["n"])}</a></td><td class="r">{x["hh"] / x["off"]:,.0f}</td><td class="r">{x["fee"]:,}만 원</td></tr>' for x in rows_)
                + "</tbody></table></div></div>")
    return ('<div class="bk-two">'
            + table("중개소 1곳당 세대가 많은 동", sorted(ranked, key=lambda x: -x["hh"] / x["off"])[:10])
            + table("중개소 1곳당 예상 월매출이 큰 동", sorted((x for x in ranked if x["off"] >= 30), key=lambda x: -x["fee"])[:10])
            + '</div><p class="foot-note">예상 월매출은 상한요율로 계산한 추정이며 실제 수입을 보장하지 않습니다. 월매출 순위는 중개소가 30곳 이상인 동만 비교했습니다.</p>')


def brokers_page():
    try:
        B = json.loads((ROOT / "data" / "brokers.json").read_text(encoding="utf-8"))
    except Exception:   # 이 자료 하나 때문에 정기 배포 전체가 멈추지 않게 한다
        return '<section class="cat-head"><div><h1>서울 동네별 중개소 개업 분석</h1><p>자료를 준비하고 있습니다.</p></div></section>'
    day, last = B["asOf"].replace("-", "."), f'{B["year"]}년 1~{B["months"]}월'
    key = "".join(f'<li><i style="opacity:{o}"></i>{t}</li>' for o, t in ((.92, "매우 높음"), (.66, "높음"), (.44, "보통"), (.26, "낮음"), (.10, "매우 낮음")))
    return (
        '<section class="cat-head"><div><h1>서울 동네별 중개소 개업 분석</h1>'
        '<p>동 이름을 넣거나 지도에서 동네를 누르면 경쟁강도가 나오고, 로그인하면(무료) 1곳당 예상 월매출, 올해 새로 등록한 중개소, 배후 세대수도 볼 수 있습니다.</p></div></section>'
        '<section id="bk"><form class="addr-q big"><label for="bk-q">동 이름</label><div class="addr-row"><input id="bk-q" type="search" autocomplete="off" placeholder="예: 역삼동, 성수동2가"><button class="btn" type="submit">보기</button></div>'
        '<p class="addr-msg" role="status"></p></form><div class="bk-opts"></div>'
        f'<div class="bk-grid"><div class="bk-map"><svg viewBox="0 0 1000 {B["h"]}" role="img" aria-label="서울 동네별 중개소 경쟁강도 지도. 키보드로는 위의 동 이름 검색을 쓰세요."></svg><button type="button" class="bk-all" hidden>서울 전체</button>'
        f'<ul class="bk-key" aria-label="경쟁강도 색">{key}<li><i style="background:var(--bar);opacity:.5"></i>비교 제외</li></ul></div>'
        f'<div class="bk-out" aria-live="polite"><h2>서울 전체</h2><dl><div><dt>영업 중인 중개소</dt><dd>{B["total"]:,}곳<small>{day} 기준, 위치가 확인된 곳</small></dd></div>'
        f'<div><dt>중개소 1곳당 세대수</dt><dd>{B["hh"] / B["total"]:,.0f}세대</dd></div>'
        f'<div><dt>1곳당 예상 월매출, 동별 중간값 (주택 중개보수)</dt><dd>약 {B["feeMid"]:,}만 원<small>상한요율을 양쪽에서 다 받았다고 본 추정</small></dd></div>'
        f'<div><dt>{B["year"]}년 새로 등록한 중개소</dt><dd>{B["newTotal"]:,}곳<small>영업 중인 곳의 {B["newTotal"] / B["total"] * 100:.1f}%</small></dd></div></dl></div></div></section>'
        '<section>' + (lock("brokers", "동별 예상 월매출, 새로 등록한 중개소, 배후 세대수") if MEMBER_ON else brokers_tops(B)) + '</section>'
        '<section><div class="sec-head"><h2>계산 방법과 한계</h2></div><ul class="principles">'
        f'<li><b>경쟁강도</b>: 동 세대수를 영업 중인 중개소 수로 나눠, 1곳당 세대가 적은 순으로 다섯 등급으로 나눴습니다. 세대수가 1,000 미만인 동은 비교에서 뺐습니다. 사무실이 많은 동네는 찾아오는 손님을 세지 못해 실제보다 치열하게 보일 수 있습니다.</li>'
        f'<li><b>예상 월매출</b>: {last}에 계약한 주택(아파트·연립·단독·오피스텔)의 중개 매매와 새 전월세에 서울시 상한요율을 적용하고, 양쪽에서 받는다고 보아 그 동네 중개소 수와 개월 수로 나눈 값입니다. 부가세는 뺐습니다. '
        '그 동네 거래를 그 동네 중개소가 똑같이 나눠 맡는다고 가정했습니다. 할인과 다른 동네 중개소가 맡은 거래는 반영하지 못합니다. 전월세는 중개소 없이 한 계약도 섞여 있어 실제보다 크게 나올 수 있습니다. 실제 수입을 보장하는 숫자가 아닙니다.</li>'
        '<li><b>같은 값이 나오는 동</b>: 실거래는 법정동까지만 공개됩니다. 잠실2동·3동처럼 한 법정동을 나눠 쓰는 동은 예상 월매출이 같게 나옵니다.</li>'
        f'<li><b>새로 등록한 중개소</b>: {B["year"]}년 등록번호를 받아 지금 영업 중인 곳입니다. 등록번호에 연도만 있어 최근 1년 대신 1월 1일부터 {day}까지로 셌습니다. 기존 사무소를 넘겨받아 새로 등록한 곳, 다른 구에서 옮겨 온 곳이 들어 있을 수 있고, 올해 열었다가 닫은 곳은 빠집니다.</li>'
        f'<li><b>출처</b>: 서울 열린데이터광장 <a href="https://data.seoul.go.kr/dataList/OA-23037/S/1/datasetView.do" target="_blank" rel="noopener noreferrer">부동산 중개업소 정보</a>({day}), '
        '<a href="https://data.seoul.go.kr/dataList/OA-21275/S/1/datasetView.do" target="_blank" rel="noopener noreferrer">부동산 실거래가</a>, '
        '<a href="https://data.seoul.go.kr/dataList/OA-21276/S/1/datasetView.do" target="_blank" rel="noopener noreferrer">부동산 전월세가</a>, '
        f'<a href="https://data.seoul.go.kr/dataList/OA-22183/S/1/datasetView.do" target="_blank" rel="noopener noreferrer">상권분석서비스 상주인구</a>({B["quarter"][:4]}년 {B["quarter"][4:]}분기). 요율은 서울특별시 주택 중개보수 등에 관한 조례 별표 1, 오피스텔은 공인중개사법 시행규칙의 전용 85㎡ 이하 요율로 계산했습니다.</li>'
        '</ul></section>')


# ---------------------------------------------------------------- 분기 상권 리포트 (/report/rent-YYYY-qN/) — 한국부동산원 임대동향 자동 정리
def rent_slug(period):
    return f"rent-{period[:4]}-q{int(period[4:])}"


def rent_quarters(data):
    arch = dict(data.get("rentArchive") or {})
    cur = data.get("rent") or {}
    if cur.get("period") and cur["period"] not in arch:
        arch[cur["period"]] = cur
    return {k: arch[k] for k in sorted(arch)}


def rent_report_page(q, quarters):
    keys = list(quarters)
    i = keys.index(q)
    R = quarters[q]
    P = quarters[keys[i - 1]] if i > 0 else None
    comparable = bool(P and P.get("base") and P.get("base") == R.get("base"))
    unit = (R.get("units") or {}).get("rent", "천원/㎡")
    areas = R.get("areas", [])
    seoul = next((a for a in areas if a.get("path") == "서울"), {})
    pseoul = next((a for a in (P or {}).get("areas", []) if a.get("path") == "서울"), {}) if comparable else {}
    lv2 = [a for a in areas if a.get("level") == 2 and a.get("name") not in AREA_SKIP]
    link = lambda a: f'<a href="/area/{e(area_slug(AREA_OFFICE_ALIAS.get(a["name"], a["name"]) if "office" in a else a["name"]))}/">{e(a["name"])}</a>'

    def top(k, field, n=5, rev=True, src=None):
        xs = [a for a in (src or lv2) if (a.get(k) or {}).get(field) is not None]
        return sorted(xs, key=lambda a: a[k][field], reverse=rev)[:n]

    def tbl(title, xs, k, field, fmt_):
        if not xs:
            return ""
        col = "공실률" if field == "vac" else "전분기 대비"
        body = "".join(f'<tr><td>{n + 1}</td><td><b>{link(a)}</b> <small>{e(a["path"].split(">")[1])}</small></td><td class="r hl">{fmt_(a[k][field])}</td></tr>' for n, a in enumerate(xs))
        return (f'<div class="panel"><h3>{e(title)}</h3><table class="mini rank"><thead><tr><th>#</th><th>상권 <small>권역</small></th>'
                f'<th class="r">{col}</th></tr></thead><tbody>{body}</tbody></table></div>')

    pctf = lambda v: f"{hup(v):.1f}%"
    sgn = lambda v: f"{v:+.2f}%"
    lines = []
    for k, tn in RENT_TYPE_NAMES:
        d = seoul.get(k) or {}
        if d.get("vac") is None:
            continue
        pd_ = (pseoul.get(k) or {}).get("vac")
        chg = f" (전분기 {hup(pd_):.1f}%에서 {hup(d['vac']) - hup(pd_):+.1f}%p)" if pd_ is not None else ""
        lines.append(f"서울 {tn} 공실률은 {hup(d['vac']):.1f}%{chg}, 임대료는 ㎡당 월 {hup(d.get('rent', 0)):.1f}{unit.replace('/㎡', '')}"
                     + (f", 임대가격지수는 전분기 대비 {d['idxQ']:+.2f}%" if d.get("idxQ") is not None else "") + "입니다.")
    f1 = (seoul.get("f1") or {}).get("vac")
    if f1 is not None:
        lines.append(f"일반 상가 1층 공실률은 {hup(f1):.1f}%입니다.")
    hi = top("mid", "vac", 1)
    if hi:
        lines.append(f"중대형 상가 공실률이 가장 높은 상권은 {hi[0]['name']}({hup(hi[0]['mid']['vac']):.1f}%)입니다.")
    up = top("mid", "idxQ", 1)
    if up:
        lines.append(f"중대형 상가 임대가격지수가 전분기보다 가장 많이 오른 곳은 {up[0]['name']}({up[0]['mid']['idxQ']:+.2f}%)입니다.")
    offices = [a for a in areas if a.get("level") == 1 and "office" in a]
    office_rows = "".join(f'<tr><td>{e(a["name"])}</td><td class="r">{fnum(a["office"].get("vac"))}</td><td class="r">{fnum(a["office"].get("rent"))}</td><td class="r">{fsign(a["office"].get("idxQ"))}</td></tr>' for a in offices)
    nav = " · ".join(f'<a href="/report/{rent_slug(k)}/">{e(quarters[k].get("label", k))}</a>' if k != q else f'<b>{e(R.get("label", q))}</b>' for k in reversed(keys))
    note = ("" if comparable else
            '<p class="foot-note">이 분기는 직전 분기와 표본 기준이 같지 않거나 직전 자료가 없어, 공실률·임대료의 분기 변화는 싣지 않았습니다. 임대가격지수 변동률은 한국부동산원이 이어 붙인 시계열로 계산했습니다.</p>')
    return (f'<section class="cat-head"><div><h1>{e(R.get("label", ""))} 서울 상권 공실률·임대료 리포트</h1>'
            f'<p>한국부동산원 상업용부동산 임대동향조사 {e(R.get("label", ""))} 자료로 서울 상권의 공실률·임대료·임대가격지수를 정리했습니다. 자료가 발표되면 자동으로 작성됩니다.</p></div></section>'
            f'<section><div class="sec-head"><h2>요약</h2></div><ul class="ix-summary">{"".join(f"<li>{e(t)}</li>" for t in lines)}</ul>{note}</section>'
            f'<section><div class="data">'
            + tbl("중대형 상가 공실률 높은 상권", top("mid", "vac"), "mid", "vac", pctf)
            + tbl("중대형 상가 공실률 낮은 상권", top("mid", "vac", rev=False), "mid", "vac", pctf)
            + tbl("임대가격지수 오른 상권 (중대형, 전분기 대비)", top("mid", "idxQ"), "mid", "idxQ", sgn)
            + tbl("임대가격지수 내린 상권 (중대형, 전분기 대비)", [a for a in top("mid", "idxQ", rev=False) if a["mid"]["idxQ"] < 0], "mid", "idxQ", sgn)
            + tbl("1층 공실률 높은 상권 (일반 상가)", top("f1", "vac"), "f1", "vac", pctf)
            + tbl("소규모 상가 공실률 높은 상권", top("small", "vac"), "small", "vac", pctf)
            + '</div></section>'
            + (f'<section><div class="sec-head"><h2>오피스 권역</h2></div><div class="table-scroll"><table class="gustats"><thead><tr><th>권역</th><th class="r">공실률 (%)</th>'
               f'<th class="r">임대료 ({e(unit)})</th><th class="r">임대가격지수 전분기</th></tr></thead><tbody>{office_rows}</tbody></table></div></section>' if office_rows else "")
            + f'<section><p class="foot-note">출처: 한국부동산원 상업용부동산 임대동향조사({e(R.get("label", ""))}, R-ONE). 공실률·임대료는 표본 건물 조사값이며 개별 건물과 다릅니다.</p>'
            f'<p><a href="/area/">상권별 페이지 →</a> · <a href="/price/#rent">상권 비교 표 →</a></p><p>다른 분기: {nav}</p>{SUBSCRIBE}</section>')


# ---------------------------------------------------------------- 공유 미리보기 이미지 (og:image)
OG_FONTS = [   # 굵은 순서대로. GitHub Actions에서는 fonts-nanum을 설치해 쓴다
    "/usr/share/fonts/truetype/nanum/NanumGothicExtraBold.ttf", "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"]
OG_FONTS_REG = ["/usr/share/fonts/truetype/nanum/NanumGothic.ttf", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"]
OG_MAP = {}   # 페이지 경로 → 이미지 주소


def _font(paths, size):
    from PIL import ImageFont
    for f in paths:
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return None


def man_text(v):
    """만 원 단위 숫자를 '1억 5,185만 원'처럼."""
    v = round(v)
    return f"{v // 10000}억 {v % 10000:,}만 원" if v >= 10000 else f"{v:,}만 원"


def make_og(key, title, big="", sub="", asof=""):
    """1200×630 미리보기 이미지를 만들고 주소를 돌려준다. 글꼴·Pillow가 없으면 None (기본 이미지 사용)."""
    try:
        from PIL import Image, ImageDraw
    except Exception:
        return None
    bold, reg = _font(OG_FONTS, 10), _font(OG_FONTS_REG, 10)
    if not bold or not reg:
        return None
    B = lambda n: _font(OG_FONTS, n)
    R = lambda n: _font(OG_FONTS_REG, n)
    im = Image.new("RGB", (1200, 630), "#F4F6F5")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 18, 630), fill="#2B3FC4")
    x = 80
    for ch in "CADENCE":   # 로고: 글자 사이를 넓게
        d.text((x, 62), ch, font=B(46), fill="#111518")
        x += d.textlength(ch, font=B(46)) + 10
    d.text((x + 14, 78), "by 빌딩러너", font=R(26), fill="#5B666C")
    # 제목: 너비 1040px 안에서 두 줄까지
    words, lines, cur = title.split(" "), [], ""
    for w_ in words:
        t = (cur + " " + w_).strip()
        if d.textlength(t, font=B(58)) <= 1040:
            cur = t
        else:
            lines.append(cur); cur = w_
    lines.append(cur)
    lines = lines[:2]
    y = 168
    for ln in lines:
        d.text((80, y), ln, font=B(58), fill="#111518"); y += 76
    if big:
        y += 26
        size = 74
        while d.textlength(big, font=B(size)) > 1040 and size > 40:
            size -= 4
        d.text((80, y), big, font=B(size), fill="#2B3FC4"); y += size + 18
    if sub:
        d.text((80, y), sub[:60], font=R(30), fill="#333C42")
    d.line((80, 548, 1120, 548), fill="#D6DCDB", width=2)
    d.text((80, 566), "cadence.bldgrunner.com", font=B(26), fill="#111518")
    foot = f"국토교통부 실거래 · {asof} 기준" if asof else "서울 빌딩 시세·실거래"
    d.text((1120 - d.textlength(foot, font=R(24)), 568), foot, font=R(24), fill="#5B666C")
    target = OUT / "og" / f"{key}.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    im.save(target, optimize=True)
    return f"{SITE}/og/{key}.png"


def build_og_images(data, rows, months, cols_unused=None):
    """주요 페이지·구별·월간 리포트의 미리보기 이미지."""
    # 실거래 숫자는 마지막으로 정상 수집한 날 기준 (공공데이터포털 장애 때 갱신일과 다를 수 있음)
    asof = ((data.get("deals") or {}).get("lastOk") or data.get("updatedAt") or "")[:10].replace("-", ".")
    seoul = med([land_py(r) for r in rows]) if rows else 0
    n = len(rows)
    base = (f"토지 3.3㎡당 {man_text(seoul)}" if seoul else "", f"서울 빌딩 실거래 최근 12개월 {n:,}건 · 중위값" if n else "")
    ins = compute_insight(data)
    pages = {
        "/": ("home", HOME_H1, *base),
        "/price/": ("price", "서울 빌딩 시세 · 권역·구·동별 평당가", *base),
        "/lookup/": ("lookup", "내 건물 시세 비교", "같은 동 실거래와 평당가 범위", "구·동·지번을 고르면 바로 비교"),
        "/deal/": ("deal", "서울 빌딩 매매 실거래 검색", f"최근 12개월 {n:,}건" if n else "", "구·용도·금액대·기간별 검색"),
        "/deal-sheet/": ("dealsheet", "이번 주 서울 빌딩 딜 시트", "새로 공개된 매매 실거래", "금액 순 · 매주 자동 정리"),
        "/report/": ("report", "상업용 부동산 시장 리포트", "월간 거래 · 공실률 · 금리", "한국부동산원 · 한국은행 · 국토교통부"),
        "/guide/": ("guide", "건물주 가이드", "세금·대출·임대차 기준과 계산기", "취득세 · 중개보수 · 상가임대차법 · RTI"),
        "/news/": ("news", "상업용 부동산 뉴스", "빌딩 매매 · 상가 · 오피스 · 정책", "언론사 원문 링크 · 3시간마다"),
        "/column/": ("column", "빌딩러너 칼럼", "상권과 빌딩 가치를 숫자로", "빌딩러너 네이버 블로그"),
        "/intro/": ("intro", "내 건물 주변은 얼마에 거래됐을까요", f"서울 빌딩 거래 {n:,}건" if n else "", "공시지가·건축물대장 바로 조회 · 비슷한 건물 실거래는 무료 로그인"),
        "/about/": ("about", "CADENCE 소개", "건물주를 위한 서울 빌딩 데이터", "출처·계산 방식·한계를 함께 적습니다"),
    }
    if ins:
        pages["/insight/"] = ("insight", "빌딩러너 인덱스", f"꼬마빌딩 토지 3.3㎡당 {man_text(ins['k3'])}",
                              f"{ins['w3']} 중위 · 50억 원 미만 · 개인 매도 {ins['indivSell']}% · 법인 매수 {ins['corpBuy']}%")
    no_deal = {"/guide/", "/news/", "/column/", "/about/", "/report/"}
    for path, (key, title, big, sub) in pages.items():
        url = make_og(key, title, big, sub, "" if path in no_deal else asof)
        if not url:
            return   # 글꼴이 없으면 모두 기본 이미지
        OG_MAP[path] = url
    for gu, gslug in GU_SLUG.items():
        rs = [r for r in rows if r["gu"] == gu]
        if rs:
            OG_MAP[f"/seoul/{gslug}/"] = make_og(f"gu-{gslug}", f"{gu} 빌딩 시세·실거래가", f"토지 3.3㎡당 {man_text(med([land_py(r) for r in rs]))}",
                                                 f"최근 12개월 실거래 {len(rs)}건 · 중위값", asof)
    for m in months:
        rs = [r for r in rows if month_key(r) == m]
        if rs:
            OG_MAP[f"/report/{month_slug(m)}/"] = make_og(f"report-{month_slug(m)}", f"{month_label(m)} 서울 빌딩 매매 거래 리포트",
                                                          f"{len(rs)}건 · {sum(r['amount'] for r in rs) / 10000:,.0f}억 원", "금액대별·구별 거래, 법인·개인 매수", asof)


# ---------------------------------------------------------------- 머리말 (SEO)
def seo_head(slug, path, title, desc, data, noindex=False, post=None):
    url = SITE + urllib.parse.quote(path, safe="/.-_~")   # 한글 주소는 사이트맵과 같은 인코딩으로
    crumbs = [{"@type": "ListItem", "position": 1, "name": "CADENCE", "item": SITE + "/"}]
    if post:
        crumbs.append({"@type": "ListItem", "position": 2, "name": "빌딩러너 칼럼", "item": SITE + "/column/"})
        crumbs.append({"@type": "ListItem", "position": 3, "name": post["title"], "item": url})
    elif path != "/":
        crumbs.append({"@type": "ListItem", "position": 2, "name": title.split(" | ")[0], "item": url})
    graph = [
        {"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": "CADENCE", "alternateName": "케이던스 매거진",
         "inLanguage": "ko-KR", "publisher": {"@id": SITE + "/#org"},
         "potentialAction": {"@type": "SearchAction", "target": SITE + "/?q={search_term_string}",
                             "query-input": "required name=search_term_string"}},
        {"@type": "NewsMediaOrganization", "@id": SITE + "/#org", "name": "CADENCE by 빌딩러너", "url": SITE + "/",
         "logo": SITE + "/assets/icon.svg", "sameAs": SOCIAL},
        {"@type": "WebPage", "@id": url + "#page", "url": url, "name": title, "description": desc, "inLanguage": "ko-KR",
         "isPartOf": {"@id": SITE + "/#website"}, "dateModified": data.get("updatedAt", "")},
        {"@type": "BreadcrumbList", "itemListElement": crumbs},
    ]
    if slug == "column":
        posts = [c for c in data.get("columns", []) if c.get("type") == "blog"][:30]
        graph.append({"@type": "ItemList", "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "url": SITE + col_path(c) if c.get("id") else c["link"], "name": c["title"]}
            for i, c in enumerate(posts)]})
    if slug == "about":
        graph.append({"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in ABOUT_FAQ]})
    if slug == "policy":   # 건물주 가이드의 질문·답 → FAQ 구조화 데이터
        facts = json.loads((ROOT / "content" / "guide.json").read_text(encoding="utf-8")).get("facts", [])
        graph.append({"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": f'{f["a"]}. {f["d"]}'}} for f in facts]})
    if post:
        graph.append({"@type": "BlogPosting", "@id": url + "#post", "headline": post["title"][:110], "description": desc,
                      "datePublished": post.get("date", ""), "inLanguage": "ko-KR", "mainEntityOfPage": {"@id": url + "#page"},
                      "author": {"@type": "Person", "name": "빌딩러너", "url": "https://blog.naver.com/morrison119"},
                      "publisher": {"@id": SITE + "/#org"}, "isBasedOn": post["link"],
                      **({"image": post["image"]} if post.get("image") else {}),
                      **({"articleSection": post["tag"]} if post.get("tag") else {})})
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    own = OG_MAP.get(path)
    img = (post or {}).get("image") or own or SITE + "/assets/og-image.png"
    return "\n".join([
        f"<title>{e(title)}</title>",
        f'<meta name="description" content="{e(desc)}">',
        f'<meta name="robots" content="{"noindex,follow" if noindex else "index,follow,max-image-preview:large"}">',
        f'<link rel="canonical" href="{e(url)}">',
        f'<link rel="alternate" type="application/rss+xml" title="CADENCE" href="{SITE}/feed.xml">',
        f'<meta property="og:type" content="{"article" if post else "website"}">',
        '<meta property="og:site_name" content="CADENCE">',
        '<meta property="og:locale" content="ko_KR">',
        f'<meta property="og:title" content="{e(title)}">',
        f'<meta property="og:description" content="{e(desc)}">',
        f'<meta property="og:url" content="{e(url)}">',
        f'<meta property="og:image" content="{img}">',
    ] + ([] if post and post.get("image") and not own else [
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
    ]) + [
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{e(title)}">',
        f'<meta name="twitter:description" content="{e(desc)}">',
        f'<meta name="twitter:image" content="{img}">',
        f'<script type="application/ld+json">{ld}</script>',
    ] + [f'<meta name="{k}" content="{e(v)}">' if v else f'<!-- {k}: 코드 발급 후 build_site.py SITE_VERIFICATION에 입력 -->'
         for k, v in SITE_VERIFICATION.items()]
      + ([f'<script async src="https://www.googletagmanager.com/gtag/js?id={e(GA4_ID)}"></script>',
          # 운영자 기기(?nocount=1로 제외한 브라우저)는 통계에서 뺀다
          f"<script>try{{if(localStorage.getItem('cadence-nocount')==='1'||/[?&]nocount=1/.test(location.search))window['ga-disable-{e(GA4_ID)}']=true}}catch(e){{}}"
          "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}"
          f"gtag('js',new Date());var u_=new URL(location.href);['gu','dong','jibun','addr','b'].forEach(function(k){{u_.searchParams.delete(k)}});gtag('config','{e(GA4_ID)}',{{page_location:u_.href}});</script>"] if GA4_ID
         else ["<!-- Google Analytics 4: 측정 ID 발급 후 build_site.py GA4_ID에 입력 -->"]))



def archive_old_pages():
    """한 번 공개한 페이지는 지우지 않는다.
    직전 배포의 주소 목록(OLD_URLS_FILE) 중 이번 빌드가 만들지 않은 페이지(1년 범위를 벗어난 월간 리포트,
    지난 주간 딜 시트, 없어진 상권 등)는 지금 공개된 모습 그대로 받아 계속 공개한다."""
    src = os.environ.get("OLD_URLS_FILE")
    if not src or not Path(src).exists():
        return []
    kept = []
    for line in Path(src).read_text(encoding="utf-8").split():
        if not line.startswith(SITE + "/"):
            continue
        path = urllib.parse.unquote(line[len(SITE):])
        if not path.endswith("/") or path == "/":
            continue
        target = OUT / path.strip("/") / "index.html"
        if target.exists() or (MEMBER_ON and path.startswith("/deal-sheet/")):   # 회원제 이전의 딜 시트에는 전체 목록이 있다
            continue
        try:
            req = urllib.request.Request(SITE + urllib.parse.quote(path), headers={"User-Agent": "CADENCE build (archive)"})
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read().decode("utf-8")
        except Exception as ex:
            print(f"보관 실패 {path}: {ex}")
            continue
        if "<html" not in body[:500].lower() or 'name="robots" content="noindex' in body:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body, encoding="utf-8")
        kept.append(path)
    if kept:
        print(f"지난 페이지 보관 {len(kept)}개: " + ", ".join(kept[:10]))
    return kept


def intro_page(template, data, rows, months):
    """/intro/ 소개 페이지(magazine/intro.html). 점 하나가 거래 한 건이라 구별 거래 수를 그대로 넣는다."""
    n = {gu: sum(r["gu"] == gu for r in rows) for gu in GU_SLUG}
    shape = dict(re.findall(r'^  "(\S+구)": \["(M[^"]+)"', template, re.M))   # index.html 의 GU_SHAPE
    assert set(shape) == set(n) and sum(n.values()) == len(rows), "소개 페이지: 구 지도와 거래 수가 맞지 않음"

    def box(d):   # 경로(M·l·z)의 바깥 상자
        xs, ys, x, y, start = [], [], 0, 0, (0, 0)
        for c, a in re.findall(r"([a-zA-Z])([^a-zA-Z]*)", d):
            v = [float(k) for k in re.findall(r"-?[\d.]+", a)]
            assert c in "Mlz", f"소개 페이지: 모르는 경로 명령 {c}"
            if c == "z":
                x, y = start
            for i in range(0, len(v), 2):
                x, y = (v[i], v[i + 1]) if c == "M" else (x + v[i], y + v[i + 1])
                xs.append(x)
                ys.append(y)
                if c == "M" and i == 0:
                    start = (x, y)
        return [min(xs), min(ys), max(xs), max(ys)]
    top = sorted(n, key=n.get, reverse=True)[:3]
    asof = ((data.get("deals") or {}).get("lastOk") or data.get("updatedAt") or "")[:10]
    title, desc = "내 건물 주변은 얼마에 거래됐을까요 | CADENCE", f"최근 12개월 서울 빌딩 거래 {len(rows):,}건을 한눈에. 지번을 넣으면 공시지가와 건축물대장이 바로 나오고, 비슷한 건물 실거래는 무료 로그인 뒤에 보입니다."
    out = (ROOT / "intro.html").read_text(encoding="utf-8")
    for k, v in {"<!--SEO-->": seo_head("intro", "/intro/", title, desc, data, noindex=True), "<!--N-->": f"{len(rows):,}",
                 "<!--TOP-->": ", ".join(f"{g} {n[g]:,}건" for g in top), "<!--PERIOD-->": f"{month_label(months[0])}~{month_label(months[-1])}",
                 "<!--SHARE-->": "·지분" if SHARE_OUT else "", "<!--ASOF-->": f"{int(asof[:4])}년 {int(asof[5:7])}월 {int(asof[8:])}일",
                 "<!--PRIVACY-->": '<a href="/privacy/">개인정보 처리방침</a>' if MEMBER_ON else "",
                 "/*MAP*/": json.dumps({g: [shape[g], box(shape[g]), n[g]] for g in n}, ensure_ascii=False, separators=(",", ":"))}.items():
        assert out.count(k) == 1, k
        out = out.replace(k, v)
    return out


def build() -> None:
    global SHARE_OUT
    if MEMBER_ON and not all(PRIVACY.values()):
        raise SystemExit("회원제를 켜려면 PRIVACY 의 책임자·메일·시행일을 먼저 채워야 합니다")
    routes = ROUTES + ([("privacy", "/privacy/", "개인정보 처리방침", "개인정보 처리방침 | CADENCE", "CADENCE(빌딩러너)가 받는 정보와 쓰는 목적, 보유 기간, 삭제 요청 방법.")] if MEMBER_ON else [])
    template = (ROOT / "index.html").read_text(encoding="utf-8")
    data_path = ROOT / "data" / "live.json"
    data = json.loads(data_path.read_text(encoding="utf-8")) if data_path.exists() else {}
    guide = json.loads((ROOT / "content" / "guide.json").read_text(encoding="utf-8"))
    market = json.loads((ROOT / "content" / "market.json").read_text(encoding="utf-8"))
    hist = (data.get("deals") or {}).get("history") or {}
    SHARE_OUT = bool(hist.get("months")) and set(hist["months"]) <= set(hist.get("noShare") or [])
    ins = compute_insight(data)
    ins_js = {k: ins[k] for k in ("k3", "k3chg", "w3", "wp3", "corpBuy", "indivSell", "flows", "topLand", "n", "kn")} if ins else None
    if ins:
        ins_js["kspark"] = [x["kland"] for x in ins["monthly"]]
        ins_js["corpSpark"] = [x["corp"] for x in ins["monthly"]]
        ins_js["sentences"] = insight_sentences(ins)
    guide_js = (("<script>window.MEMBER_ON = 1;" + ("window.NAVER_ON = 1;" if NAVER_FROM else "") + ("window.GOOGLE_ON = 1;" if GOOGLE_FROM else "") + "</script>" if MEMBER_ON else "") + "<script>window.INSIGHT = " + json.dumps(ins_js, ensure_ascii=False).replace("</", "<\\/") + ";\n"
                "window.GUIDE_DATA = " + json.dumps(guide, ensure_ascii=False).replace("</", "<\\/") + ";\n"
                "window.MARKET_DATA = " + json.dumps(market, ensure_ascii=False).replace("</", "<\\/") + ";\n"
                "window.AREA_GEO = " + json.dumps({k: [[v[i], v[i + 1]] for i in range(0, len(v), 2)] for k, v in AREA_GEO.items()}, ensure_ascii=False) + ";</script>")

    # 상단 날짜: 스크립트를 실행하지 않는 검색 로봇에게도 빌드한 날(한국 시각)이 보이게
    today_kst = dt.datetime.now(KST)
    template = re.sub(r'(<span id="today" class="num">)[^<]*(</span>)',
                      lambda m_: m_.group(1) + f'{today_kst:%Y.%m.%d} ({"월화수목금토일"[today_kst.weekday()]})' + m_.group(2), template, count=1)
    a, b = template.index("<!--SEO:start-->"), template.index("<!--SEO:end-->") + len("<!--SEO:end-->")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    def page(slug, path, name, title, desc, noindex=False, gu=None):
        out = template[:a] + seo_head(slug, path, title, desc, data, noindex) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1)
        body = prerender(slug, name, desc, data, guide, market, gu) if not noindex else head("찾는 페이지가 없습니다", "주소가 바뀌었거나 없어진 페이지입니다.")
        return out.replace("<!--PRERENDER-->", body, 1)

    rows = ((data.get("deals") or {}).get("history") or {}).get("rows", [])
    months = ((data.get("deals") or {}).get("history") or {}).get("months", [])
    build_og_images(data, rows, months)
    print(f"공유 이미지 {len(OG_MAP)}개" if OG_MAP else "공유 이미지: 글꼴이 없어 기본 이미지 사용")
    period = f"{months[0][:4]}.{months[0][4:]}~{months[-1][:4]}.{months[-1][4:]}" if months else ""
    for gu, gslug in GU_SLUG.items():
        n = sum(1 for r in rows if r["gu"] == gu)
        path = f"/seoul/{gslug}/"
        title = f"{gu} 빌딩 시세·실거래가 (토지·연면적 평당가) | CADENCE"
        desc = (f"서울 {gu} 빌딩·꼬마빌딩 매매 실거래가와 토지·연면적 평당가. 국토교통부 신고 자료"
                + (f" {period} {n}건" if n else "") + " 기준, 3시간마다 갱신합니다.")
        target = OUT / "seoul" / gslug / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page("gu", path, gu, title, desc, gu=gu), encoding="utf-8")
    R, areas = area_list(data)
    for x in areas:
        path = f"/area/{area_slug(x['name'])}/"
        vac = [(tn, (x.get(k) or {}).get("vac")) for k, tn in RENT_TYPE_NAMES if (x.get(k) or {}).get("vac") is not None]
        title = f"{x['name']} 상권 공실률·임대료 ({R.get('label', '')}) | CADENCE"
        desc = (f"서울 {x['name']} 상권 " + ", ".join(f"{tn} 공실률 {hup(v):.1f}%" for tn, v in vac)
                + f". 한국부동산원 임대동향조사 {R.get('label', '')} 임대료·임대가격지수 추이와 주변 빌딩 실거래를 함께 봅니다.")
        out = template[:a] + seo_head("area", path, title, desc, data) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", area_page(x, areas, R, rows), 1)
        target = OUT / "area" / area_slug(x["name"]) / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")
    if areas:
        title = f"서울 상권별 공실률·임대료 ({R.get('label', '')}) | CADENCE"
        desc = f"한국부동산원 임대동향조사 {R.get('label', '')} 기준 서울 {len(areas)}개 상권의 중대형·소규모 상가·오피스 공실률, 1층 공실률, 임대료."
        out = template[:a] + seo_head("area", "/area/", title, desc, data) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", area_index_page(areas, R), 1)
        (OUT / "area").mkdir(parents=True, exist_ok=True)
        (OUT / "area" / "index.html").write_text(out, encoding="utf-8")
    rquarters = rent_quarters(data)
    for q, R_ in rquarters.items():
        path = f"/report/{rent_slug(q)}/"
        S_ = next((x for x in R_.get("areas", []) if x.get("path") == "서울"), {})
        title = f"{R_.get('label', q)} 서울 상권 공실률·임대료 리포트 | CADENCE"
        desc = (f"한국부동산원 임대동향조사 {R_.get('label', q)}: 서울 중대형 상가 공실률 {fnum((S_.get('mid') or {}).get('vac'))}%, "
                f"소규모 상가 {fnum((S_.get('small') or {}).get('vac'))}%, 오피스 {fnum((S_.get('office') or {}).get('vac'))}%. 공실률 높은 상권, 임대료 오른 상권 정리.")
        out = template[:a] + seo_head("rentreport", path, title, desc, data) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", rent_report_page(q, rquarters), 1)
        target = OUT / "report" / rent_slug(q) / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")
    cols = [c for c in data.get("columns", []) if c.get("type") == "blog" and c.get("id")]
    idx = area_index(rows)
    for c in cols:
        path = f"/column/{c['id']}/"
        title = f"{c['title']} | 빌딩러너 칼럼"
        desc = (c.get("summary") or c["title"])[:150]
        out = template[:a] + seo_head("post", path, title, desc, data, post=c) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", column_page(c, cols, rows, idx), 1)
        target = OUT / "column" / c["id"] / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")
    # 월간 거래 리포트
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    report_months = [m for m in months if any(month_key(r) == m for r in rows)]
    for m in report_months:
        path = f"/report/{month_slug(m)}/"
        n = sum(1 for r in rows if month_key(r) == m)
        title = f"{month_label(m)} 서울 빌딩 매매 거래 리포트 | CADENCE"
        desc = (f"{month_label(m)} 서울 빌딩 매매 {n}건: 거래금액, 금액대별·구별 거래, 법인·개인 매수, 금액 상위 거래. "
                "국토교통부 실거래 신고 자료 기준.")
        out = template[:a] + seo_head("monthly", path, title, desc, data) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", deals_notice(data) + monthly_page(m, months, rows, today), 1)
        target = OUT / "report" / month_slug(m) / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")
    # 주간 딜 시트 지난 주 페이지
    weeks = sorted({week_of(dt.date.fromisoformat(r["seen"])) for r in rows if r.get("seen")}, reverse=True)[:12]
    for w in weeks:
        a_, b_ = week_range(w)
        rs = sheet_rows(rows, a_, b_)
        path = f"/deal-sheet/{w}/"
        title = f"{week_label(w)} 서울 빌딩 딜 시트 | CADENCE"
        desc = (f"{week_label(w)} 국토교통부 실거래 자료에서 새로 확인된 서울 빌딩 매매 {sum(r['n'] for r in rs)}건: "
                "구별 거래, 금액 상위 거래, 금리, 공실률 높은 상권을 한 페이지로 정리했습니다.")
        out = template[:a] + seo_head("sheetweek", path, title, desc, data) + template[b:]
        out = out.replace("<!--DATA-->", guide_js, 1).replace("<!--PRERENDER-->", deal_sheet(f"{week_label(w)} 서울 빌딩 딜 시트", week_label(w), rs, weeks, w,
                                                                                week_brief(w, rs, rows, data, areas, R, today), (a_, b_)), 1)
        target = OUT / "deal-sheet" / w / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")
    # RSS (월간 리포트, 주간 딜 시트, 칼럼)
    now = dt.datetime.now(KST)
    feed = []
    for m in report_months:
        y, mo = int(m[:4]), int(m[4:])
        pub = min(dt.datetime(y + (mo == 12), mo % 12 + 1, 1, 9, tzinfo=KST), now)
        n = sum(1 for r in rows if month_key(r) == m)
        feed.append((f"{month_label(m)} 서울 빌딩 매매 거래 리포트", f"/report/{month_slug(m)}/", f"{month_label(m)} 서울 빌딩 매매 {n}건 집계", pub))
    for w in weeks:
        a_, b_ = week_range(w)
        pub = min(dt.datetime(b_.year, b_.month, b_.day, 21, tzinfo=KST), now)
        feed.append((f"{week_label(w)} 서울 빌딩 딜 시트", f"/deal-sheet/{w}/", f"새로 공개된 서울 빌딩 매매 {sum(r['n'] for r in sheet_rows(rows, a_, b_))}건", pub))
    for q, R_ in rquarters.items():
        try:
            pub = dt.datetime.fromisoformat(R_.get("fetchedAt") or "")
        except Exception:
            pub = now
        feed.append((f"{R_.get('label', q)} 서울 상권 공실률·임대료 리포트", f"/report/{rent_slug(q)}/", "한국부동산원 임대동향조사로 본 서울 상권 공실률·임대료", min(pub, now)))
    for c in cols:
        try:
            pub = dt.datetime.fromisoformat(c["date"])
        except Exception:
            continue
        feed.append((c["title"], f"/column/{c['id']}/", c.get("summary") or c["title"], pub))
    (OUT / "feed.xml").write_text(rss_feed(feed, now), encoding="utf-8")
    for old, new in REDIRECTS.items():
        t = OUT / old.strip("/") / "index.html"
        t.parent.mkdir(parents=True, exist_ok=True)
        t.write_text(f'<!doctype html><meta charset="utf-8"><title>이동합니다</title><link rel="canonical" href="{SITE}{new}">'
                     f'<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url={new}">'
                     f'<a href="{new}">새 주소로 이동</a>', encoding="utf-8")

    for slug, path, name, title, desc in routes:
        target = OUT / path.strip("/") / "index.html" if path != "/" else OUT / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page(slug, path, name, title, desc), encoding="utf-8")
    (OUT / "404.html").write_text(page("404", "/404.html", "없는 페이지", "찾는 페이지가 없습니다 | CADENCE", "주소가 바뀌었거나 없어진 페이지입니다.", noindex=True), encoding="utf-8")

    if rows:   # 메뉴와 사이트맵에는 넣지 않는다 (블로그·SNS 링크 전용)
        try:
            out = intro_page(template, data, rows, months)
            (OUT / "intro").mkdir(exist_ok=True)
            (OUT / "intro" / "index.html").write_text(out, encoding="utf-8")
        except Exception as ex:   # 소개 페이지가 실패해도 사이트 배포는 계속한다
            print("소개 페이지 실패:", ex)

    for d in ("data", "assets"):
        if (ROOT / d).exists():
            shutil.copytree(ROOT / d, OUT / d, dirs_exist_ok=True)

    if rows:
        try:
            (OUT / "data" / "areas.json").write_text(json.dumps(area_numbers(data, rows), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        except Exception as ex:   # 부동판용 자료가 실패해도 사이트 배포는 계속한다 (부동판은 칸을 숨긴다)
            print("동네 숫자 실패:", ex)

    # 주간 요약: 새 실거래 알림 메일용 data/weekly.json + 대표가 복사해 올리는 /share/weekly/ (검색 제외)
    try:
        import weekly_post
        weekly_post.build(data, rows, areas, R.get("label", ""), GU_SLUG, SITE, OUT,
                          lambda n: _font(OG_FONTS, n), lambda n: _font(OG_FONTS_REG, n), dt.datetime.now(KST).date())
    except Exception as ex:   # 주간 글이 실패해도 사이트 배포는 계속한다
        print("주간 요약 실패:", ex)

    if MEMBER_ON:
        write_member_split(data, {c["id"]: h for c in cols if (h := area_block(c, rows, idx))})

    archived = archive_old_pages()
    lastmod = (data.get("updatedAt") or dt.datetime.now(dt.timezone.utc).isoformat())[:10]
    urls = "".join(f"<url><loc>{SITE}{path}</loc><lastmod>{lastmod}</lastmod><changefreq>{'hourly' if slug in ('home', 'deal', 'price', 'news', 'insight') else 'daily'}</changefreq></url>"
                   for slug, path, *_ in routes if slug not in ("sell", "buy"))
    urls += "".join(f"<url><loc>{SITE}/seoul/{v}/</loc><lastmod>{lastmod}</lastmod><changefreq>daily</changefreq></url>" for v in GU_SLUG.values())
    urls += "".join(f"<url><loc>{SITE}/report/{rent_slug(q)}/</loc><lastmod>{lastmod}</lastmod><changefreq>monthly</changefreq></url>" for q in rquarters)
    if areas:
        urls += f"<url><loc>{SITE}/area/</loc><lastmod>{lastmod}</lastmod><changefreq>weekly</changefreq></url>"
        urls += "".join(f"<url><loc>{SITE}/area/{urllib.parse.quote(area_slug(x['name']))}/</loc><lastmod>{lastmod}</lastmod><changefreq>weekly</changefreq></url>" for x in areas)
    urls += "".join(f"<url><loc>{SITE}/deal-sheet/{w}/</loc><lastmod>{lastmod}</lastmod><changefreq>weekly</changefreq></url>" for w in weeks)
    urls += "".join(f"<url><loc>{SITE}/report/{month_slug(m)}/</loc><lastmod>{lastmod}</lastmod><changefreq>{'monthly' if month_settled(m, today) else 'daily'}</changefreq></url>" for m in report_months)
    urls += "".join(f"<url><loc>{SITE}/column/{c['id']}/</loc><lastmod>{(c.get('date') or lastmod)[:10]}</lastmod><changefreq>weekly</changefreq></url>" for c in cols)
    urls += "".join(f"<url><loc>{SITE}{urllib.parse.quote(p_)}</loc><lastmod>{lastmod}</lastmod><changefreq>yearly</changefreq></url>" for p_ in archived)
    (OUT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n', encoding="utf-8")
    (OUT / f"{INDEXNOW_KEY}.txt").write_text(INDEXNOW_KEY, encoding="utf-8")
    (OUT / "indexnow-urls.txt").write_text("\n".join([SITE + p for _, p, *_ in routes if p not in ("/sell/", "/buy/")]
                                                     + [f"{SITE}/seoul/{v}/" for v in GU_SLUG.values()]
                                                     + [f"{SITE}/report/{rent_slug(q)}/" for q in rquarters]
                                                     + ([f"{SITE}/area/"] if areas else [])
                                                     + [f"{SITE}/area/{urllib.parse.quote(area_slug(x['name']))}/" for x in areas]
                                                     + [f"{SITE}/column/{c['id']}/" for c in cols]
                                                     + [f"{SITE}/report/{month_slug(m)}/" for m in report_months]
                                                     + [f"{SITE}/deal-sheet/{w}/" for w in weeks]
                                                     + [f"{SITE}{urllib.parse.quote(p_)}" for p_ in archived]), encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nDisallow: /share/\n\nSitemap: {SITE}/sitemap.xml\n", encoding="utf-8")
    print(f"빌드 완료: {OUT} (페이지 {len(routes)}개 + 구별 {len(GU_SLUG)}개 + 상권 {len(areas)}개 + 칼럼 {len(cols)}개 + 월간 리포트 {len(report_months)}개 + 404, sitemap.xml, robots.txt)")


if __name__ == "__main__":
    build()
