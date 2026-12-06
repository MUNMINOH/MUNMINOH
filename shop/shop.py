"""스마트스토어 구매대행 자동화 도구.

  1. source   해외에서 뜨는 상품 찾기 + 네이버 수요·경쟁 확인 + 카테고리 매칭
  2~3. listing  원본 상품 정보 → 깔끔한 상품명·옵션 정리 + 상세페이지 기획안·카피
  4. check    지재권(상표·디자인)·광고 표현·인증 대상 키워드 검수 (listing 에 자동 포함)
  5. cs       고객 문의 → 브랜드 톤에 맞춘 답변 초안
     auto     1 → 2~4 를 한 번에 (소싱한 상위 N개 상품의 등록 자료까지)

사용 예:
    python shop/shop.py source --hint 주방용품
    python shop/shop.py listing https://www.amazon.com/dp/XXXX --cost 12.99
    python shop/shop.py listing shop/examples/sample_product.txt
    python shop/shop.py check "산리오 쿠로미 st 파우치"
    python shop/shop.py cs "주문한 지 2주 됐는데 아직도 안 와요"
    python shop/shop.py auto --top 3
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pricing  # noqa: E402

DEFAULT_MODEL = "claude-opus-5-5"
FALLBACK_BETA = "server-side-fallback-2026-07-01"
HERE = Path(__file__).resolve().parent
TODAY = dt.date.today()


# ====================================================================== Claude


def _client():
    try:
        import anthropic
    except ImportError:
        sys.exit("anthropic 패키지가 없습니다. pip install -r shop/requirements.txt 를 먼저 실행하세요.")
    if not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")):
        sys.exit("ANTHROPIC_API_KEY 가 설정되어 있지 않습니다. shop/README.md 의 'API 키 설정'을 보세요.")
    return anthropic.Anthropic()


def ask_claude(prompt: str, *, model: str, system: str | None = None, schema: dict | None = None,
               web: int = 0, effort: str = "medium") -> tuple[str | dict, list[str]]:
    """Claude 한 번 호출. schema 가 있으면 dict, 없으면 텍스트를 돌려준다.

    web > 0 이면 웹 검색·페이지 읽기 도구를 그 횟수만큼 쓸 수 있게 한다.
    (웹 도구와 JSON 형식 고정은 함께 쓰지 않는다. 필요하면 조사 → 정리 두 번에 나눠 부른다.)
    돌려주는 두 번째 값은 참고한 웹 페이지 주소 목록.
    """
    client = _client()
    messages: list[dict] = [{"role": "user", "content": prompt}]
    kwargs: dict = dict(
        model=model,
        max_tokens=16000,
        # 안전 필터에 걸리면 서버가 다른 모델로 자동 재시도
        betas=[FALLBACK_BETA],
        fallbacks="default",
        output_config={"effort": effort},
    )
    if system:
        kwargs["system"] = system
    if schema:
        kwargs["output_config"]["format"] = {"type": "json_schema", "schema": schema}
    if web:
        kwargs["tools"] = [
            {"type": "web_search_20260209", "name": "web_search", "max_uses": web},
            {"type": "web_fetch_20260209", "name": "web_fetch", "max_uses": web},
        ]

    assistant_content: list = []
    sources: list[str] = []
    for _ in range(6):  # 웹 도구를 오래 쓰면 중간에 멈췄다가(pause_turn) 이어서 진행한다
        resp = client.beta.messages.create(messages=messages, **kwargs)
        assistant_content += list(resp.content)
        for block in resp.content:
            if block.type == "web_search_tool_result" and isinstance(block.content, list):
                sources += [r.url for r in block.content if getattr(r, "url", None)]
            elif block.type == "web_fetch_tool_result" and getattr(block.content, "url", None):
                sources.append(block.content.url)
        if resp.stop_reason != "pause_turn":
            break
        messages = [messages[0], {"role": "assistant", "content": assistant_content}]

    if resp.stop_reason == "refusal":
        sys.exit("Claude가 이 요청을 거절했습니다. 입력 내용을 바꿔 다시 시도해 보세요.")
    if resp.stop_reason == "max_tokens":
        print("  ! 답변이 길어 중간에 잘렸을 수 있습니다.", file=sys.stderr)

    text = "".join(b.text for b in resp.content if b.type == "text").strip()
    if not text:
        text = "".join(b.text for b in assistant_content if b.type == "text").strip()
    sources = list(dict.fromkeys(sources))
    if schema:
        return json.loads(text), sources
    return text, sources


# ====================================================================== 네이버 (선택)


def naver_keys() -> tuple[str, str] | None:
    cid, secret = os.environ.get("NAVER_CLIENT_ID"), os.environ.get("NAVER_CLIENT_SECRET")
    return (cid, secret) if cid and secret else None


def _naver(path: str, *, params: dict | None = None, body: dict | None = None) -> dict:
    cid, secret = naver_keys()
    url = "https://openapi.naver.com" + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={
        "X-Naver-Client-Id": cid,
        "X-Naver-Client-Secret": secret,
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def _strip_tags(s: str) -> str:
    return re.sub(r"<[^>]+>", "", s or "")


def naver_shop_stats(keyword: str) -> dict:
    """네이버 쇼핑 검색: 등록 상품 수(경쟁), 최저가, 실제 상품들이 많이 쓰는 카테고리."""
    data = _naver("/v1/search/shop.json", params={"query": keyword, "display": 40, "sort": "sim"})
    items = data.get("items", [])
    cats = Counter(
        " > ".join(c for c in (it.get(f"category{i}") for i in range(1, 5)) if c)
        for it in items
    )
    cats.pop("", None)
    prices = [int(it["lprice"]) for it in items if str(it.get("lprice", "")).isdigit() and int(it["lprice"]) > 0]
    top_cat, top_n = cats.most_common(1)[0] if cats else ("", 0)
    return {
        "listings": int(data.get("total", 0)),
        "min_price": min(prices) if prices else None,
        "median_price": sorted(prices)[len(prices) // 2] if prices else None,
        "category": top_cat,
        "category_share": round(top_n / len(items) * 100) if items else 0,
        "sample_titles": [_strip_tags(it.get("title", "")) for it in items[:5]],
    }


def naver_trend(keywords: list[str], weeks: int = 16) -> dict[str, dict]:
    """네이버 데이터랩 검색어 트렌드: 최근 4주 검색량이 그 전 8주보다 얼마나 늘었는지(%)."""
    out: dict[str, dict] = {}
    start = TODAY - dt.timedelta(weeks=weeks)
    for i in range(0, len(keywords), 5):  # 한 번에 5개까지
        chunk = keywords[i:i + 5]
        data = _naver("/v1/datalab/search", body={
            "startDate": start.isoformat(),
            "endDate": TODAY.isoformat(),
            "timeUnit": "week",
            "keywordGroups": [{"groupName": k, "keywords": [k]} for k in chunk],
        })
        for res in data.get("results", []):
            series = [p["ratio"] for p in sorted(res.get("data", []), key=lambda p: p["period"])]
            recent, prior = series[-4:], series[-12:-4]
            growth = None
            if len(series) >= 8 and sum(prior) > 0:
                growth = round((sum(recent) / len(recent)) / (sum(prior) / len(prior)) * 100 - 100)
            out[res["title"]] = {"growth_pct": growth, "weeks": len(series)}
    return out


# ====================================================================== 1. 소싱

SOURCING_SCHEMA = {
    "type": "object",
    "properties": {
        "candidates": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name_en": {"type": "string"},
                    "name_ko": {"type": "string"},
                    "naver_keyword": {"type": "string"},
                    "what": {"type": "string"},
                    "why_rising": {"type": "string"},
                    "evidence_urls": {"type": "array", "items": {"type": "string"}},
                    "product_url": {"type": "string"},
                    "overseas_price_usd": {"type": "string"},
                    "category_guess": {"type": "string"},
                    "risk_notes": {"type": "string"},
                },
                "required": ["name_en", "name_ko", "naver_keyword", "what", "why_rising",
                             "evidence_urls", "product_url", "overseas_price_usd",
                             "category_guess", "risk_notes"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["candidates"],
    "additionalProperties": False,
}


def cmd_source(args) -> list[dict]:
    hint = f"관심 분야: {args.hint}\n" if args.hint else ""
    exclude = f"제외할 것: {args.exclude}\n" if args.exclude else ""
    print(f"[1/3] 해외 라이징 상품 조사 중 (웹 검색, 1~3분)...")
    research, sources = ask_claude(
        f"""오늘은 {TODAY.isoformat()} 입니다. 한국 네이버 스마트스토어에서 '해외 구매대행'으로 팔 상품을 찾고 있습니다.
지금 해외에서 판매량·관심이 빠르게 오르는 상품 {args.count + 5}개를 웹에서 직접 찾아 주세요.
{hint}{exclude}
찾아볼 곳 (최근 1~4주 자료 위주):
- Amazon Movers & Shakers, Best Sellers 신규 진입, New Releases
- TikTok Shop / #TikTokMadeMeBuyIt, Instagram·Reddit 화제 상품
- AliExpress·Temu 인기 상품, Google Trends 급상승 검색어

고를 때 기준:
- 브랜드가 없거나 일반 명칭으로 팔 수 있는 상품 (유명 브랜드·캐릭터·라이선스 상품은 제외)
- 구매대행으로 팔기 어려운 것 제외: 전기·배터리·무선 제품(KC·전파 인증), 어린이·유아 제품(KC),
  식품·건강기능식품·화장품·의약외품(식약처), 의료기기, 무기류, 대형·고중량 상품
- 한국에서 아직 흔하지 않거나, 막 뜨기 시작한 상품을 우선
- 근거가 확인되지 않은 상품은 넣지 말 것

각 상품마다: 영어 이름, 무엇인지, 왜 뜨는지(구체적 근거와 출처 링크), 해외 판매가(USD),
판매 페이지 링크, 한국 소비자가 네이버에서 검색할 만한 한국어 키워드, 주의할 점을 적어 주세요.""",
        model=args.model, web=args.searches, effort="high",
    )

    print("[2/3] 후보 정리 중...")
    data, _ = ask_claude(
        f"""아래 조사 결과를 정리해 상품 후보 최대 {args.count + 5}개를 JSON 으로 만들어 주세요.

규칙:
- name_ko: 한국어 일반 명칭(브랜드 없이), naver_keyword: 네이버 쇼핑 검색창에 칠 2~3단어 한국어 키워드
- category_guess: 네이버 스마트스토어 카테고리 경로 추정 (예: 생활/건강 > 주방용품 > 조리도구 > 뒤집개)
- evidence_urls: 조사 결과에 실제로 나온 링크만. product_url: 판매 페이지 링크(없으면 빈 문자열)
- risk_notes: 상표·디자인권, 인증, 통관, 배송 관련 주의점 (없으면 '특이사항 없음')
- 근거가 약한 후보는 빼 주세요.

조사 결과:
{research}

참고 링크:
{chr(10).join(sources[:60])}""",
        model=args.model, schema=SOURCING_SCHEMA,
    )
    cands = data["candidates"]

    if naver_keys():
        print("[3/3] 네이버 검색 트렌드·경쟁 상품 수·카테고리 확인 중...")
        try:
            trends = naver_trend([c["naver_keyword"] for c in cands])
        except Exception as e:  # 데이터랩 권한이 없을 수 있음
            print(f"  ! 데이터랩 검색어 트렌드 조회 실패: {e}", file=sys.stderr)
            trends = {}
        for c in cands:
            c["naver_growth_pct"] = trends.get(c["naver_keyword"], {}).get("growth_pct")
            try:
                c["naver"] = naver_shop_stats(c["naver_keyword"])
            except Exception as e:
                print(f"  ! 쇼핑 검색 실패 ({c['naver_keyword']}): {e}", file=sys.stderr)
                c["naver"] = None
        # 한국 검색량이 오르는 순 → 그다음 경쟁 상품 수가 적은 순
        cands.sort(key=lambda c: (
            -(c.get("naver_growth_pct") if c.get("naver_growth_pct") is not None else -999),
            (c.get("naver") or {}).get("listings", 10**9),
        ))
    else:
        print("[3/3] 네이버 API 키가 없어 국내 수요·경쟁 확인은 건너뜁니다 (README 참고).")

    cands = cands[: args.count]
    out = args.out / "sourcing" / TODAY.isoformat()
    out.mkdir(parents=True, exist_ok=True)
    (out / "candidates.json").write_text(json.dumps(cands, ensure_ascii=False, indent=2), encoding="utf-8")
    write_sourcing_csv(cands, out / "candidates.csv")
    (out / "candidates.md").write_text(sourcing_md(cands), encoding="utf-8")
    print(f"\n완료: {out}")
    for i, c in enumerate(cands, 1):
        nv = c.get("naver") or {}
        extra = ""
        if c.get("naver_growth_pct") is not None:
            extra += f" | 국내 검색 {c['naver_growth_pct']:+d}%"
        if nv:
            extra += f" | 경쟁 {nv['listings']:,}개"
        print(f"  {i}. {c['name_ko']} ({c['naver_keyword']}){extra}")
    return cands


def matched_category(c: dict) -> tuple[str, str]:
    nv = c.get("naver") or {}
    if nv.get("category"):
        return nv["category"], f"네이버 실제 상품 {nv['category_share']}%가 사용"
    return c["category_guess"], "추정 (네이버 키 등록 시 실제 카테고리로 확인)"


def write_sourcing_csv(cands: list[dict], path: Path) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as f:  # 엑셀에서 한글 깨짐 방지
        w = csv.writer(f)
        w.writerow(["순위", "상품", "검색 키워드", "국내 검색 증가(%)", "네이버 경쟁 상품 수",
                    "네이버 최저가", "카테고리", "카테고리 근거", "해외가(USD)", "판매 링크", "주의"])
        for i, c in enumerate(cands, 1):
            nv = c.get("naver") or {}
            cat, why = matched_category(c)
            w.writerow([i, c["name_ko"], c["naver_keyword"], c.get("naver_growth_pct", ""),
                        nv.get("listings", ""), nv.get("min_price", ""), cat, why,
                        c["overseas_price_usd"], c["product_url"], c["risk_notes"]])


def sourcing_md(cands: list[dict]) -> str:
    lines = [f"# 라이징 상품 후보 ({TODAY.isoformat()})", ""]
    for i, c in enumerate(cands, 1):
        nv = c.get("naver") or {}
        cat, why = matched_category(c)
        lines += [f"## {i}. {c['name_ko']} ({c['name_en']})", "",
                  f"- **무엇**: {c['what']}",
                  f"- **왜 뜨나**: {c['why_rising']}",
                  f"- **해외 판매가**: {c['overseas_price_usd']}",
                  f"- **카테고리**: {cat}  _({why})_",
                  f"- **네이버 키워드**: {c['naver_keyword']}"]
        if c.get("naver_growth_pct") is not None:
            lines.append(f"- **국내 검색량**: 최근 4주가 이전 8주보다 {c['naver_growth_pct']:+d}%")
        if nv:
            mp = f"{nv['min_price']:,}원" if nv.get("min_price") else "-"
            lines.append(f"- **네이버 경쟁**: 상품 {nv['listings']:,}개, 최저가 {mp}")
            lines += [f"  - 비슷한 상품: {t}" for t in nv["sample_titles"][:3]]
        lines.append(f"- **주의**: {c['risk_notes']}")
        if c["product_url"]:
            lines.append(f"- **판매 링크**: {c['product_url']}")
        lines += [f"- 근거: {u}" for u in c["evidence_urls"]]
        lines.append("")
    return "\n".join(lines)


# ====================================================================== 2~3. 상품 등록 자료

LISTING_SCHEMA = {
    "type": "object",
    "properties": {
        "product_name": {"type": "string"},
        "product_name_alternatives": {"type": "array", "items": {"type": "string"}},
        "tags": {"type": "array", "items": {"type": "string"}},
        "category": {"type": "string"},
        "specs": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"label": {"type": "string"}, "value": {"type": "string"}},
                "required": ["label", "value"],
                "additionalProperties": False,
            },
        },
        "option_groups": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "values": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "original": {"type": "string"},
                                "clean": {"type": "string"},
                                "note": {"type": "string"},
                            },
                            "required": ["original", "clean", "note"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["name", "values"],
                "additionalProperties": False,
            },
        },
        "target_customer": {"type": "string"},
        "selling_points": {"type": "array", "items": {"type": "string"}},
        "thumbnail_ideas": {"type": "array", "items": {"type": "string"}},
        "detail_sections": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "goal": {"type": "string"},
                    "visual": {"type": "string"},
                    "copy": {"type": "string"},
                },
                "required": ["title", "goal", "visual", "copy"],
                "additionalProperties": False,
            },
        },
        "facts_to_verify": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["product_name", "product_name_alternatives", "tags", "category", "specs",
                 "option_groups", "target_customer", "selling_points", "thumbnail_ideas",
                 "detail_sections", "facts_to_verify"],
    "additionalProperties": False,
}

LISTING_RULES = """[상품명 규칙 - 네이버 쇼핑 검색 가이드 기준]
- 50자 이내. 순서: (핵심 상품 키워드) + (차별 특징·소재·기능) + (용도·대상) + (색상·사이즈·수량은 옵션으로 빼기)
- 넣지 말 것: 타사 브랜드·캐릭터·모델명, '스타일/st/st.' 같은 짝퉁 암시, 특수문자(★♥【】 등),
  홍보 문구(무료배송·할인·최저가·사은품·인기·추천·1위), 같은 단어 반복, 상품과 관계없는 키워드 나열
- 사람이 읽기 자연스러운 한국어. 중국어·영어 원문 잔재, 판매처 코드, 이상한 번역투 제거

[옵션 정리 규칙]
- 옵션명은 짧고 표준적으로: 색상, 사이즈, 구성, 타입 등
- 옵션값 표기를 통일: 색상은 한국어(블랙, 화이트, 그레이...), 사이즈는 S/M/L 또는 수치+단위(30cm)
- 'original' 에는 원본 옵션값을 그대로 적기 (구매대행 발주 때 해외 판매처 옵션과 맞춰 보는 용도)
- 원본에 없는 옵션을 지어내지 말 것. 애매하면 note 에 '원본 확인 필요'

[태그] 스마트스토어 검색 태그 10개. 상품명에 이미 들어간 단어보다 연관 검색어·사용 상황 위주. 브랜드명 금지.

[상세페이지 기획]
- 스마트스토어 모바일 기준. 위에서 아래로 스크롤하며 '사야 할 이유'가 쌓이는 흐름:
  첫 화면 훅(공감되는 문제 or 결과) → 핵심 장점 3가지 → 실제 사용 장면 → 일반 제품과 비교 →
  디테일·소재 → 사이즈·스펙 표 → 자주 묻는 질문 → 구매대행 안내(배송 기간·통관·반품) 순을 기본으로,
  상품에 맞게 조정
- 각 섹션: 목적(goal), 이미지·GIF 연출 지시(visual), 실제 들어갈 카피(copy)
- 카피는 짧은 문장, 구체적 숫자·상황 위주. 근거 없는 효능·최상급·비교우위 주장 금지
- 원본에서 확인 안 되는 사실(소재, 인증, 수치)은 카피에 [확인 필요] 로 표시하고 facts_to_verify 에 모으기
- thumbnail_ideas: 대표 이미지 연출 3안 (네이버 대표이미지는 글자·워터마크 없이 상품이 잘 보이게)"""


def read_source(src: str) -> str:
    if src == "-":
        return sys.stdin.read()
    p = Path(src)
    if p.exists():
        return p.read_text(encoding="utf-8")
    return src  # 그냥 붙여 넣은 글


def load_brand() -> str:
    p = HERE / "brand.md"
    return p.read_text(encoding="utf-8") if p.exists() else ""


def cmd_listing(args) -> None:
    for i, src in enumerate(args.source, 1):
        tag = f"[{i}/{len(args.source)}] " if len(args.source) > 1 else ""
        make_listing(src, args, tag)


def make_listing(src: str, args, tag: str = "", extra: str = "") -> Path:
    if re.match(r"https?://", src):
        print(f"{tag}상품 페이지 읽는 중: {src}")
        raw, _ = ask_claude(
            f"""이 상품 페이지를 읽고, 상품 등록에 필요한 원본 정보를 빠짐없이 옮겨 적어 주세요.
{src}

적을 것: 원본 상품명, 가격, 옵션(옵션명과 옵션값 원문 그대로, 옵션별 가격 차이), 소재·크기·무게·구성품,
판매 설명의 핵심 내용, 리뷰에서 자주 나오는 장점·불만, 브랜드·제조사.
페이지를 읽지 못했으면 '읽지 못함' 이라고만 적고 내용을 지어내지 마세요.""",
            model=args.model, web=3, effort="low",
        )
        if raw.strip().startswith("읽지 못함") or len(raw) < 80:
            sys.exit("상품 페이지를 읽지 못했습니다 (사이트가 막았을 수 있음).\n"
                     "페이지 내용을 복사해 텍스트 파일로 저장한 뒤 그 파일을 넣어 주세요.")
    else:
        raw = read_source(src)
    if args.cost:
        raw += f"\n\n[판매자 메모] 해외 매입가: {args.cost}"
    raw += extra

    print(f"{tag}상품명·옵션 정리 + 상세페이지 기획 중...")
    brand = load_brand()
    listing, _ = ask_claude(
        f"""네이버 스마트스토어 해외 구매대행 상품 등록 자료를 만들어 주세요.

{LISTING_RULES}

[우리 스토어 정보 - 구매대행 안내 섹션과 톤에 반영]
{brand or '(없음)'}

[원본 상품 정보]
{raw}""",
        model=args.model, schema=LISTING_SCHEMA, effort="high",
    )

    check = None
    if not args.no_check:
        all_text = "\n".join([
            listing["product_name"], *listing["product_name_alternatives"], " ".join(listing["tags"]),
            *[f"{g['name']}: {v['clean']}" for g in listing["option_groups"] for v in g["values"]],
            *[s["copy"] for s in listing["detail_sections"]],
        ])
        check = run_check(all_text, args, tag=tag, original=raw, category=listing["category"])

    out = args.out / "listings" / safe_name(listing["product_name"])
    out.mkdir(parents=True, exist_ok=True)
    meta = make_meta(args, out, source=src if re.match(r"https?://", src) else "")
    (out / "listing.json").write_text(json.dumps({"meta": meta, "listing": listing, "check": check, "raw": raw},
                                                 ensure_ascii=False, indent=2), encoding="utf-8")
    write_options_csv(listing, out / "options.csv")
    (out / "listing.md").write_text(listing_md(listing, check, meta), encoding="utf-8")
    verdict = f" | 검수: {check['verdict']}" if check else ""
    price = f" | 판매가 {meta['price']:,}원 (이익 {meta['quote']['recommended']['profit']:,}원)" if meta.get("price") else ""
    print(f"{tag}완료: {out}\n    [{meta['code']}] {listing['product_name']}{verdict}{price}")
    return out


def next_code(listings_dir: Path) -> str:
    """판매자 상품코드 P0001, P0002 ... (스마트스토어 '판매자 상품코드'에 넣어 주문과 연결)."""
    n = 0
    for p in listings_dir.glob("*/listing.json"):
        try:
            code = json.loads(p.read_text(encoding="utf-8")).get("meta", {}).get("code", "")
        except (ValueError, OSError):
            continue
        if re.fullmatch(r"P\d+", code or ""):
            n = max(n, int(code[1:]))
    return f"P{n + 1:04d}"


def make_meta(args, out: Path, source: str = "") -> dict:
    """상품코드·판매처 링크·매입가·무게·추천 판매가. 같은 폴더에 다시 만들면 상품코드는 유지."""
    old = {}
    if (out / "listing.json").exists():
        try:
            old = json.loads((out / "listing.json").read_text(encoding="utf-8")).get("meta", {})
        except ValueError:
            pass
    meta = {"code": old.get("code") or next_code(out.parent), "source_url": source or old.get("source_url", ""),
            "created": old.get("created") or TODAY.isoformat(), "weight_kg": args.weight or old.get("weight_kg", 0),
            "origin": args.origin or old.get("origin", "")}
    if "shipping_krw" in old:  # 판매처 배송비를 직접 넣어 둔 상품은 유지
        meta["shipping_krw"] = old["shipping_krw"]
    money = pricing.parse_money(args.cost) if args.cost else None
    if money:
        meta["cost"] = {"amount": money[0], "currency": money[1]}
    elif old.get("cost"):
        meta["cost"] = old["cost"]
    if meta.get("cost"):
        q = pricing.quote(meta["cost"]["amount"], meta["cost"]["currency"], weight_kg=meta["weight_kg"],
                          origin=meta["origin"], sell_price=args.sell or None, shipping_krw=meta.get("shipping_krw"))
        meta["quote"] = q
        meta["price"] = int(args.sell) if args.sell else q["recommended"]["price"]
    return meta


def write_options_csv(listing: dict, path: Path) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["옵션명", "옵션값(등록용)", "원본 옵션값(발주용)", "메모"])
        for g in listing["option_groups"]:
            for v in g["values"]:
                w.writerow([g["name"], v["clean"], v["original"], v["note"]])


def listing_md(L: dict, check: dict | None, meta: dict | None = None) -> str:
    md = [f"# {L['product_name']}", ""]
    if meta:
        md += [f"상품코드 **{meta['code']}**" + (f" · 판매처 {meta['source_url']}" if meta.get("source_url") else ""), ""]
        if meta.get("quote"):
            md += ["## 판매가", "", "```", pricing.quote_text(meta["quote"]), "```", ""]
        else:
            md += ["> 매입가(--cost)를 넣지 않아 판매가를 계산하지 않았습니다. `python shop/shop.py price 매입가 --weight 무게` 로 계산하세요.", ""]
    if check:
        md += [f"> **검수 결과: {check['verdict']}** — {check['summary']}", ""]
        if check["safe_product_name"] and check["safe_product_name"] != L["product_name"]:
            md += [f"> 검수 반영 상품명: **{check['safe_product_name']}**", ""]
    md += ["## 상품명", "", f"- **추천**: {L['product_name']} ({len(L['product_name'])}자)"]
    md += [f"- 대안: {a}" for a in L["product_name_alternatives"]]
    md += ["", "## 카테고리", "", L["category"], "", "## 검색 태그", "",
           ", ".join(check["safe_tags"] if check else L["tags"]), "", "## 옵션", "",
           "| 옵션명 | 등록용 | 원본(발주용) | 메모 |", "|---|---|---|---|"]
    md += [f"| {cell(g['name'])} | {cell(v['clean'])} | {cell(v['original'])} | {cell(v['note'])} |"
           for g in L["option_groups"] for v in g["values"]]
    md += ["", "## 스펙", "", "| 항목 | 내용 |", "|---|---|"]
    md += [f"| {cell(s['label'])} | {cell(s['value'])} |" for s in L["specs"]]
    md += ["", "## 누구에게, 왜", "", f"**타깃**: {L['target_customer']}", ""]
    md += [f"- {p}" for p in L["selling_points"]]
    md += ["", "## 대표 이미지(썸네일) 연출안", ""]
    md += [f"{i}. {t}" for i, t in enumerate(L["thumbnail_ideas"], 1)]
    md += ["", "## 상세페이지 기획안", ""]
    for i, s in enumerate(L["detail_sections"], 1):
        md += [f"### {i}. {s['title']}", "", f"- 목적: {s['goal']}", f"- 이미지 연출: {s['visual']}",
               "", "```", s["copy"], "```", ""]
    if L["facts_to_verify"]:
        md += ["## 등록 전 확인할 사실", ""] + [f"- [ ] {f}" for f in L["facts_to_verify"]] + [""]
    if check:
        md += [check_md(check)]
    return "\n".join(md)


# ====================================================================== 4. 지재권·표현 검수

CHECK_SCHEMA = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": ["등록 가능", "수정 후 등록", "등록 보류"]},
        "summary": {"type": "string"},
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "keyword": {"type": "string"},
                    "risk_type": {"type": "string", "enum": [
                        "상표권", "디자인권", "특허", "저작권·캐릭터", "짝퉁 암시",
                        "표시광고(과장·효능)", "인증 필요(KC·전파·식약처)", "통관·반입 제한", "기타"]},
                    "level": {"type": "string", "enum": ["높음", "중간", "낮음"]},
                    "reason": {"type": "string"},
                    "fix": {"type": "string"},
                },
                "required": ["keyword", "risk_type", "level", "reason", "fix"],
                "additionalProperties": False,
            },
        },
        "safe_product_name": {"type": "string"},
        "safe_tags": {"type": "array", "items": {"type": "string"}},
        "manual_checks": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["verdict", "summary", "findings", "safe_product_name", "safe_tags", "manual_checks"],
    "additionalProperties": False,
}


def load_risk_words() -> dict[str, list[str]]:
    """shop/risk_words.txt: '# 분류' 줄 아래에 한 줄에 하나씩."""
    groups: dict[str, list[str]] = {}
    current = "기타"
    p = HERE / "risk_words.txt"
    if not p.exists():
        return groups
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("#"):
            current = line.lstrip("#").strip()
            continue
        groups.setdefault(current, []).append(line)
    return groups


def scan_risk_words(text: str) -> list[tuple[str, str]]:
    hits = []
    for group, words in load_risk_words().items():
        for w in words:
            if re.fullmatch(r"[A-Za-z0-9 .\-]+", w):  # 영문은 단어 단위로 (st 가 best 에 걸리지 않게)
                found = re.search(rf"(?<![A-Za-z]){re.escape(w)}(?![A-Za-z])", text, re.I)
            else:
                found = w in text
            if found:
                hits.append((group, w))
    return hits


def run_check(text: str, args, *, tag: str = "", original: str = "", category: str = "") -> dict:
    hits = scan_risk_words(text + "\n" + original)
    hit_txt = "\n".join(f"- [{g}] {w}" for g, w in hits) or "- 없음"
    print(f"{tag}지재권·표현 검수 중 (사전 걸림 {len(hits)}개)...")

    research = ""
    if not args.no_web:
        research, sources = ask_claude(
            f"""한국 네이버 스마트스토어에 해외 구매대행으로 올릴 상품 문구입니다.
지식재산권·광고 표현 위험을 웹에서 확인해 주세요.

확인할 것:
1. 상품명·태그·카피에 들어간 단어 중 한국에 등록된 상표(브랜드·제품명·캐릭터)일 수 있는 것.
   특히 일반명사처럼 보이지만 실제로는 상표인 단어(예: 특정 회사가 등록한 제품명). KIPRIS·기사·판례 검색 활용.
2. 이 상품의 생김새가 특정 회사 제품·캐릭터 디자인을 베낀 것으로 알려졌는지 (디자인권·저작권 분쟁, 짝퉁 단속 사례).
3. 이 상품군이 한국에서 구매대행 판매 시 KC·전파·식약처 인증이나 통관 제한 대상인지.
4. 네이버 쇼핑에서 이 상품군·키워드로 판매 중지·지재권 신고가 잦은지.

확인된 사실과 출처만 적고, 확인 못 한 것은 '확인 못 함'으로 적어 주세요.

카테고리: {category or '미정'}
검수할 문구:
{text}

원본 상품 정보(참고):
{original[:4000]}""",
            model=args.model, web=5 if args.cmd == "auto" else args.searches, effort="medium",
        )
        research += "\n\n참고 링크:\n" + "\n".join(sources[:30])

    result, _ = ask_claude(
        f"""한국 네이버 스마트스토어 해외 구매대행 상품의 등록 전 검수를 해 주세요.
판단 기준: 상표법, 디자인보호법, 저작권법(캐릭터), 부정경쟁방지법, 표시광고법,
전기용품·생활용품·어린이제품 안전관리법(KC), 전파법, 식품·화장품·의료기기 관련 법, 네이버 쇼핑 운영정책.

- findings: 위험한 단어·표현마다 하나씩. fix 에는 바꿔 쓸 표현이나 조치를 구체적으로.
  사전 걸림 목록은 단순 글자 일치라 오탐이 있을 수 있음 → 실제 맥락에서 문제없으면 넣지 말 것.
- '호환'(예: 아이폰 호환)처럼 타사 상표를 설명용으로만 쓰는 경우는 '중간'으로 두고 조심해서 쓰는 방법을 fix 에.
- verdict: 높음이 하나라도 있으면 '수정 후 등록' 이상. 상품 자체가 짝퉁·인증 없이 판매 불가로 보이면 '등록 보류'.
- safe_product_name / safe_tags: 위험 요소를 뺀 등록용 상품명(50자 이내)과 태그 10개.
- manual_checks: 사람이 직접 확인해야 할 일 (예: KIPRIS(kipris.or.kr)에서 'OOO' 상표 검색, KC 대상 여부 확인).
- 이 검수는 법률 자문이 아니라 사전 점검이라는 전제로, 확실하지 않은 것은 확실하다고 쓰지 말 것.

카테고리: {category or '미정'}

[검수할 문구]
{text}

[사전 위험 단어 사전에 걸린 것]
{hit_txt}

[웹 조사 결과]
{research or '(웹 조사 생략)'}""",
        model=args.model, schema=CHECK_SCHEMA, effort="high",
    )
    return result


def check_md(c: dict) -> str:
    md = ["## 지재권·표현 검수", "", f"**결과: {c['verdict']}** — {c['summary']}", ""]
    if c["findings"]:
        md += ["| 위험도 | 단어·표현 | 유형 | 이유 | 이렇게 바꾸세요 |", "|---|---|---|---|---|"]
        order = {"높음": 0, "중간": 1, "낮음": 2}
        for f in sorted(c["findings"], key=lambda f: order[f["level"]]):
            md.append(f"| {f['level']} | {cell(f['keyword'])} | {f['risk_type']} | {cell(f['reason'])} | {cell(f['fix'])} |")
        md.append("")
    md += [f"**검수 반영 상품명**: {c['safe_product_name']}", "",
           f"**검수 반영 태그**: {', '.join(c['safe_tags'])}", ""]
    if c["manual_checks"]:
        md += ["**직접 확인할 것**", ""] + [f"- [ ] {m}" for m in c["manual_checks"]] + [""]
    md += ["_자동 사전 점검 결과이며 법률 자문이 아닙니다. 상표는 KIPRIS(kipris.or.kr)에서 최종 확인하세요._", ""]
    return "\n".join(md)


def cmd_check(args) -> None:
    text = read_source(args.text)
    c = run_check(text, args)
    out = args.out / "checks"
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{dt.datetime.now():%Y%m%d-%H%M%S}.md"
    path.write_text(f"# 검수 대상\n\n```\n{text}\n```\n\n" + check_md(c), encoding="utf-8")
    print(f"\n결과: {c['verdict']} — {c['summary']}")
    for f in c["findings"]:
        print(f"  [{f['level']}] {f['keyword']} ({f['risk_type']}) → {f['fix']}")
    print(f"  수정 상품명: {c['safe_product_name']}")
    print(f"\n저장: {path}")


# ====================================================================== 5. CS 답변

CS_SCHEMA = {
    "type": "object",
    "properties": {
        "inquiries": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "inquiry": {"type": "string"},
                    "type": {"type": "string", "enum": [
                        "배송 지연·조회", "통관·개인통관고유부호", "관부가세", "취소", "반품·환불",
                        "교환", "불량·파손·오배송", "상품 문의", "리뷰·불만", "기타"]},
                    "mood": {"type": "string", "enum": ["차분", "불만", "화남", "매우 화남"]},
                    "urgent": {"type": "boolean"},
                    "reply": {"type": "string"},
                    "reply_softer": {"type": "string"},
                    "need_to_check": {"type": "array", "items": {"type": "string"}},
                    "do_not_promise": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["inquiry", "type", "mood", "urgent", "reply", "reply_softer",
                             "need_to_check", "do_not_promise"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["inquiries"],
    "additionalProperties": False,
}


def cmd_cs(args) -> None:
    text = read_source(args.message)
    items = [t.strip() for t in re.split(r"^-{3,}\s*$", text, flags=re.M) if t.strip()]
    brand = load_brand()
    if not brand:
        print("  ! shop/brand.md 가 없어 기본 톤으로 씁니다.", file=sys.stderr)
    order = f"\n[주문 정보]\n{args.order}\n" if args.order else ""
    print(f"CS 답변 초안 작성 중 ({len(items)}건)...")
    data, _ = ask_claude(
        f"""네이버 스마트스토어 해외 구매대행 스토어의 고객 문의에 보낼 답변 초안을 써 주세요.

[스토어 정책과 말투 - 반드시 따를 것]
{brand or '정중하고 친절한 존댓말. 고객님 호칭.'}
{order}
작성 규칙:
- 첫 문장에서 고객 감정을 인정하고(변명 X), 둘째 문장부터 지금 상황과 다음 단계를 구체적으로.
- 스토어 정책에 없는 보상·환불·날짜는 약속하지 말 것. 모르는 사실(배송 위치, 날짜 등)은
  [확인 후 기입: 무엇] 처럼 빈칸으로 남기기.
- 고객 잘못을 탓하는 표현, '규정상 불가' 같은 차가운 표현 금지. 안 되는 것은 이유와 대안을 함께.
- 구매대행 특성(해외 배송 기간, 통관, 해외 반송비)을 고객이 이해하기 쉽게 설명.
- 네이버 톡톡·Q&A 에 바로 붙여 넣을 수 있는 길이 (5~10문장). 이모지는 스토어 정책을 따름.
- reply: 기본 답변, reply_softer: 더 공감·사과를 강조한 답변(화난 고객용).
- need_to_check: 답장 보내기 전에 판매자가 확인할 것. do_not_promise: 이 건에서 약속하면 안 되는 것.
- urgent: 취소 요청·파손·강한 불만·신고 언급 등 오늘 안에 처리해야 하면 true.

[고객 문의] ({len(items)}건, 각각 따로 답변)
""" + "\n\n".join(f"<문의 {i}>\n{t}\n</문의 {i}>" for i, t in enumerate(items, 1)),
        model=args.model, schema=CS_SCHEMA, effort="medium",
    )
    out = args.out / "cs"
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{dt.datetime.now():%Y%m%d-%H%M%S}.md"
    md = []
    for i, q in enumerate(data["inquiries"], 1):
        flag = " 🔴 오늘 처리" if q["urgent"] else ""
        block = [f"## 문의 {i} — {q['type']} / {q['mood']}{flag}", "", f"> {q['inquiry']}", "",
                 "### 답변", "", q["reply"], "", "### 더 부드러운 버전", "", q["reply_softer"], ""]
        if q["need_to_check"]:
            block += ["**보내기 전 확인**", ""] + [f"- [ ] {c}" for c in q["need_to_check"]] + [""]
        if q["do_not_promise"]:
            block += ["**약속하면 안 되는 것**", ""] + [f"- {c}" for c in q["do_not_promise"]] + [""]
        md += block
        print("\n" + "\n".join(block))
    path.write_text("# CS 답변 초안\n\n" + "\n".join(md), encoding="utf-8")
    path.with_suffix(".json").write_text(json.dumps(data["inquiries"], ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"저장: {path}")


# ====================================================================== auto: 1 → 2~4


def cmd_auto(args) -> None:
    cands = cmd_source(args)
    picked = [c for c in cands if c["product_url"]][: args.top] or cands[: args.top]
    print(f"\n상위 {len(picked)}개 상품의 등록 자료를 만듭니다.\n")
    for i, c in enumerate(picked, 1):
        info = (f"상품: {c['name_en']} / {c['name_ko']}\n설명: {c['what']}\n뜨는 이유: {c['why_rising']}\n"
                f"해외 판매가: {c['overseas_price_usd']}\n주의: {c['risk_notes']}\n판매 링크: {c['product_url']}")
        cat, why = matched_category(c)
        extra = f"\n\n[카테고리 참고] {cat} ({why})"
        try:
            if c["product_url"]:
                make_listing(c["product_url"], args, f"[{i}/{len(picked)}] ", extra="\n\n[소싱 메모]\n" + info + extra)
            else:
                make_listing(info, args, f"[{i}/{len(picked)}] ", extra=extra)
        except SystemExit as e:  # 페이지를 못 읽으면 소싱 정보만으로 진행
            print(f"  ! {e} → 소싱 정보만으로 만듭니다.")
            make_listing(info, args, f"[{i}/{len(picked)}] ", extra=extra)


# ====================================================================== 판매가·등록 엑셀·발주·성과


def cmd_price(args) -> None:
    money = pricing.parse_money(args.cost)
    if not money:
        sys.exit("매입가를 숫자로 넣어 주세요. 예: 12.99, $12.99, 45위안")
    q = pricing.quote(money[0], money[1], weight_kg=args.weight, qty=args.qty, origin=args.origin,
                      sell_price=args.sell or None)
    print(pricing.quote_text(q))


def cmd_reprice(args) -> None:
    """settings.json 을 고친 뒤 모든 등록 자료의 판매가를 다시 계산."""
    import catalog as cat
    n = 0
    for it in cat.load_catalog(args.out / "listings"):
        meta = it["meta"]
        if not meta.get("cost"):
            continue
        q = pricing.quote(meta["cost"]["amount"], meta["cost"]["currency"], weight_kg=meta.get("weight_kg", 0),
                          origin=meta.get("origin", ""), sell_price=args.keep_sell and meta.get("price") or None,
                          shipping_krw=meta.get("shipping_krw"))
        old = meta.get("price")
        meta["quote"] = q
        meta["price"] = meta.get("price") if args.keep_sell and old else q["recommended"]["price"]
        path = it["dir"] / "listing.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["meta"] = meta
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        (it["dir"] / "listing.md").write_text(listing_md(it["listing"], it["check"], meta), encoding="utf-8")
        print(f"  [{it['code']}] {old or '-'} → {meta['price']:,}원 (이익 {(q.get('at_sell_price') or q['recommended'])['profit']:,}원)")
        n += 1
    print(f"판매가 다시 계산: {n}개" if n else "매입가가 들어간 등록 자료가 없습니다.")


def cmd_export(args) -> None:
    import catalog as cat
    items = cat.load_catalog(args.out / "listings", *args.include)
    if not items:
        sys.exit("등록 자료가 없습니다. 먼저 listing 으로 만들어 주세요.")
    path = args.out / f"스마트스토어_등록준비_{TODAY:%Y%m%d}.xlsx"
    path.parent.mkdir(parents=True, exist_ok=True)
    st = cat.export_xlsx(items, path)
    print(f"대량 등록 준비 엑셀: {path}")
    print(f"  상품 {st['rows']}개 · 판매가 없음 {st['no_price']}개 · 등록 보류 {st['held']}개")
    print("  엑셀 '사용법' 시트대로 스마트스토어 일괄등록 양식에 옮겨 붙이세요.")


def cmd_orders(args) -> None:
    import catalog as cat
    import orders as od
    items = cat.load_catalog(args.out / "listings", *args.include)
    all_orders = []
    for f in args.files:
        if not Path(f).exists():
            sys.exit(f"파일이 없습니다: {f}")
        try:
            got = od.parse_orders(Path(f), args.password)
        except ValueError as e:
            sys.exit(f"{f}: {e}")
        print(f"  {f}: 주문 {len(got)}건")
        all_orders += got
    if not all_orders:
        sys.exit("주문이 없습니다.")
    po = od.build_po(all_orders, items)
    out = args.out / "orders"
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"발주_{dt.datetime.now():%Y%m%d-%H%M}.xlsx"
    od.write_po_xlsx(po, path)
    added, updated = od.update_ledger(all_orders, items, args.out / "sales" / "ledger.csv")
    warn = [r for r in po if r["확인 필요"]]
    print(f"\n발주 시트: {path}  ({len(po)}건, 확인 필요 {len(warn)}건)")
    for r in warn[:15]:
        print(f"  ! {r['상품주문번호']} {r['상품명'][:20]} → {r['확인 필요'].replace(chr(10), ' / ')}")
    print(f"판매 장부: 새 주문 {added}건, 갱신 {updated}건 (개인정보는 장부에 남기지 않음)")
    print("현황판 갱신: python shop/shop.py dashboard")


def cmd_report(args) -> dict:
    import catalog as cat
    import orders as od
    items = cat.load_catalog(args.out / "listings", *args.include)
    rep = od.sales_report(args.out / "sales" / "ledger.csv", items, days=args.days)
    (args.out / "sales").mkdir(parents=True, exist_ok=True)
    (args.out / "sales" / "report.json").write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    t = rep["totals"]
    if getattr(args, "quiet", False):
        return rep
    print(f"최근 {rep['days']}일 ({rep['from']} ~ {rep['to']}): 주문 {t['orders']}건 · 매출 {t['revenue']:,}원 · 추정 이익 {t['profit']:,}원 · 취소/반품 {t['cancelled']}건")
    for g in ("주력", "가능성", "정리 후보"):
        ps = [p for p in rep["products"] if p["group"] == g]
        if ps:
            print(f"  [{g}] " + ", ".join(f"{p['product'][:16]}({p['orders']}건)" for p in ps[:8]))
    return rep


def cmd_dashboard(args) -> None:
    import make_dashboard as mdb
    args.quiet = True
    if (args.out / "listings").exists() or (args.out / "sales").exists():
        cmd_report(args)
    path = mdb.build(args.out, args.out / "dashboard.html", extra=args.include)
    print(f"현황판: {path}  (더블클릭해서 브라우저로 여세요)")


# ====================================================================== main


def cell(text) -> str:
    """마크다운 표 칸 안에 들어갈 수 있게 줄바꿈·| 정리."""
    return str(text).replace("|", "/").replace("\n", " ")


def safe_name(text: str) -> str:
    name = re.sub(r'[\\/:*?"<>|\n\r\t]', "", text).strip()
    return name[:40] or "product"


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows 콘솔 한글
        sys.stderr.reconfigure(encoding="utf-8")

    p = argparse.ArgumentParser(description="스마트스토어 구매대행 자동화: 소싱 → 상품명·옵션 → 상세 기획 → 지재권 검수 → CS")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--model", default=DEFAULT_MODEL, help=f"Claude 모델 (기본 {DEFAULT_MODEL})")
    common.add_argument("--out", type=Path, default=Path("output"), help="결과 폴더 (기본 output)")
    sub = p.add_subparsers(dest="cmd", required=True)

    sourcing = argparse.ArgumentParser(add_help=False)
    sourcing.add_argument("--hint", default="", help="관심 분야 (예: 주방용품, 캠핑, 반려동물)")
    sourcing.add_argument("--exclude", default="", help="제외할 것 (예: 의류, 대형가구)")
    sourcing.add_argument("--count", type=int, default=10, help="후보 개수 (기본 10)")

    listing = argparse.ArgumentParser(add_help=False)
    listing.add_argument("--cost", default="", help="해외 매입가 (예: 12.99, $12.99, 45위안)")
    listing.add_argument("--weight", type=float, default=0.0, help="상품 무게 kg (배송비 계산용, 예: 0.3)")
    listing.add_argument("--origin", default="", help="출발 국가 (US 면 면세 한도 200달러 적용)")
    listing.add_argument("--sell", type=int, default=0, help="판매가를 직접 정할 때 (원)")
    listing.add_argument("--no-check", action="store_true", help="지재권 검수 건너뛰기")

    checking = argparse.ArgumentParser(add_help=False)
    checking.add_argument("--no-web", action="store_true", help="검수 때 웹 조사 생략 (빠르고 저렴, 정확도 낮음)")

    s = sub.add_parser("source", parents=[common, sourcing], help="1. 해외 라이징 상품 소싱 + 카테고리 매칭")
    s.add_argument("--searches", type=int, default=12, help="웹 검색 최대 횟수 (기본 12)")
    s.set_defaults(func=cmd_source)

    l = sub.add_parser("listing", parents=[common, listing, checking], help="2~4. 상품명·옵션 정리, 상세 기획, 검수")
    l.add_argument("source", nargs="+", help="상품 링크, 원본 정보 텍스트 파일, 또는 - (붙여넣기)")
    l.add_argument("--searches", type=int, default=5, help="검수 웹 검색 최대 횟수 (기본 5)")
    l.set_defaults(func=cmd_listing)

    c = sub.add_parser("check", parents=[common, checking], help="4. 지재권·표현 검수만")
    c.add_argument("text", help="검수할 문구 또는 텍스트 파일")
    c.add_argument("--searches", type=int, default=5, help="웹 검색 최대 횟수 (기본 5)")
    c.set_defaults(func=cmd_check)

    q = sub.add_parser("cs", parents=[common], help="5. CS 답변 초안")
    q.add_argument("message", help="고객 문의 글 또는 텍스트 파일 (여러 건은 --- 줄로 구분)")
    q.add_argument("--order", default="", help="주문 정보 (예: '11/12 주문, 미국 출고 11/15, 통관 중')")
    q.set_defaults(func=cmd_cs)

    a = sub.add_parser("auto", parents=[common, sourcing, listing, checking], help="1→2~4 한 번에")
    a.add_argument("--top", type=int, default=3, help="등록 자료까지 만들 상품 수 (기본 3)")
    a.add_argument("--searches", type=int, default=12, help="웹 검색 최대 횟수 (기본 12)")
    a.set_defaults(func=cmd_auto)

    inc = argparse.ArgumentParser(add_help=False)
    inc.add_argument("--include", type=Path, nargs="*", default=[], help="함께 읽을 다른 등록 자료 폴더 (예: shop/runs/2026-11-30/listings)")

    pr = sub.add_parser("price", help="판매가·마진 계산")
    pr.add_argument("cost", help="매입가 (예: 12.99, $12.99, 45위안)")
    pr.add_argument("--weight", type=float, default=0.0, help="무게 kg")
    pr.add_argument("--qty", type=int, default=1, help="묶음 수량")
    pr.add_argument("--origin", default="", help="출발 국가 (US 면 면세 한도 200달러)")
    pr.add_argument("--sell", type=int, default=0, help="이 판매가로 팔면 얼마 남는지")
    pr.set_defaults(func=cmd_price)

    rp = sub.add_parser("reprice", parents=[common], help="settings.json 수정 후 모든 판매가 다시 계산")
    rp.add_argument("--keep-sell", action="store_true", help="이미 정한 판매가는 두고 이익만 다시 계산")
    rp.set_defaults(func=cmd_reprice)

    ex = sub.add_parser("export", parents=[common, inc], help="스마트스토어 대량 등록 준비 엑셀")
    ex.set_defaults(func=cmd_export)

    od = sub.add_parser("orders", parents=[common, inc], help="주문 엑셀 → 발주 시트 + 판매 장부")
    od.add_argument("files", nargs="+", help="스마트스토어에서 내려받은 주문 엑셀(xlsx/csv)")
    od.add_argument("--password", default="", help="주문 엑셀 비밀번호 (다운로드 때 정한 것)")
    od.set_defaults(func=cmd_orders)

    rt = sub.add_parser("report", parents=[common, inc], help="판매 성과 (상품별 주문·매출·이익, 주력/정리 후보)")
    rt.add_argument("--days", type=int, default=30, help="최근 며칠 (기본 30)")
    rt.set_defaults(func=cmd_report)

    db = sub.add_parser("dashboard", parents=[common, inc], help="HTML 현황판 만들기 (output/dashboard.html)")
    db.add_argument("--days", type=int, default=30, help="판매 성과 기간 (기본 30일)")
    db.set_defaults(func=cmd_dashboard)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
