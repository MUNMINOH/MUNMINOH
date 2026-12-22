"""주간 요약: data/weekly.json(새 실거래 알림 메일용) + /share/weekly/(블로그·카카오·인스타 글 초안).

문안 틀: magazine/content/weekly_post_template.md (marketing 담당 작성, review 검수).
/share/weekly/ 는 대표가 복사해 올리는 작업용 페이지라 검색에 내보내지 않는다(noindex, 사이트맵 제외).
'새로 공개된 거래'는 CADENCE가 국토교통부 자료에서 처음 확인한 날(seen) 기준 지난 7일이다.
"""
import datetime as dt
import html
import json

PY = 3.3058
FORBIDDEN = ["역대급", "폭락", "폭등", "급등", "급락", "적기", "추천", "매수", "매도", "매물", "중개", "문의", "전망", "예상", "블라인드"]
FIXED_OK = "빌딩러너는 공인중개사가 아니며, 이 글은 공개 자료를 정리한 것입니다. 매물 소개나 중개는 하지 않습니다."


def _won_eok(man):
    v = man / 10000
    return f"{v:,.0f}" if v >= 100 else f"{v:,.1f}".rstrip("0").rstrip(".")


def _man_text(v):
    v = round(v)
    if v >= 10000:
        return f"{v // 10000}억 원" if v % 10000 == 0 else f"{v // 10000}억 {v % 10000:,}만 원"
    return f"{v:,}만 원"


def _day(d):
    return f"{d.month}월 {d.day}일"


def _rate(r, end):
    """그 주 마지막 날(또는 그 전 마지막 값)의 값과, 그 값의 날짜에서 7일 전 대비 bp.
    같은 주 딜 시트(build_site.rate_at)와 같은 기준이라 두 결과물의 금리가 같다."""
    series = (r or {}).get("series") or []
    a = [x for x in series if x[0] <= end.strftime("%Y%m%d")]
    if not a or a[-1][0] < (end - dt.timedelta(days=6)).strftime("%Y%m%d"):
        return None
    cut = (dt.datetime.strptime(a[-1][0], "%Y%m%d").date() - dt.timedelta(days=7)).strftime("%Y%m%d")
    old = [v for d, v in series if d <= cut]
    return {"v": a[-1][1], "bp": round((a[-1][1] - old[-1]) * 100) if old else None, "date": a[-1][0]}


def _bp_long(bp):
    if bp is None:
        return None
    if bp == 0:
        return "변동이 없습니다"
    return f"{abs(bp)}bp(0.{abs(bp):02d}%포인트) {'올랐습니다' if bp > 0 else '내렸습니다'}" if abs(bp) < 100 else f"{abs(bp)}bp {'올랐습니다' if bp > 0 else '내렸습니다'}"


def _bp_short(bp):
    return "변동 없음" if bp == 0 else (f"{'+' if bp > 0 else '-'}{abs(bp)}bp" if bp is not None else "")


def compute(data, rows, areas, rent_label, gu_slug, site, today):
    # 보내는 날과 상관없이 '직전 월~일요일'로 고정한다 (월요일 아침 메일·글이 같은 기간을 본다)
    end = today - dt.timedelta(days=today.weekday() + 1)
    start = end - dt.timedelta(days=6)
    pstart, pend = start - dt.timedelta(days=7), start - dt.timedelta(days=1)
    seen = lambda r, a, b: r.get("seen") and a.isoformat() <= r["seen"] <= b.isoformat()
    new = [r for r in rows if seen(r, start, end)]
    prev_n = sum(1 for r in rows if seen(r, pstart, pend))
    top = sorted(new, key=lambda r: -(r.get("amount") or 0))[:3]
    cnt = {}
    for r in new:
        cnt[r["gu"]] = cnt.get(r["gu"], 0) + 1
    gus = sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    rates = data.get("rates") or {}
    from decimal import Decimal, ROUND_HALF_UP   # 사이트 화면과 같은 사사오입 (17.45 → 17.5)
    r1 = lambda v: float(Decimal(str(v)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    vac = sorted([(a["name"], r1(a["mid"]["vac"])) for a in areas if (a.get("mid") or {}).get("vac") is not None], key=lambda x: -x[1])[:3]
    return {
        "week": end.isoformat(), "id": f"w{end:%y%m%d}", "sheet": "{}-w{:02d}".format(*end.isocalendar()[:2]), "label": f"{_day(start)}~{_day(end)}", "start": start.isoformat(), "end": end.isoformat(),
        "n": len(new), "prevN": prev_n,
        "deals": [{k: r.get(k) for k in ("gu", "dong", "use", "landArea", "buildingArea", "built", "amount", "date")} for r in sorted(new, key=lambda r: r.get("date") or "", reverse=True)],
        "top": [{"gu": r["gu"], "dong": r["dong"], "amount": r["amount"], "landPy": round(r["amount"] / (r["landArea"] / PY)) if r.get("landArea") else None,
                 "ba": r.get("buildingArea"), "built": r.get("built") or ""} for r in top],
        "gus": gus, "ktb3": _rate(rates.get("ktb3"), end), "corp": _rate(rates.get("corp"), end),
        "vac": vac, "vacLabel": rent_label, "guSlug": gu_slug,
    }


def texts(w, site):
    """채널별 글. 문안 틀의 대체 문장 규칙을 따른다."""
    # 링크의 원고 표시(utm_content)는 카드 파일명의 원고ID와 같게 둔다 (CLAUDE.md 소재 이름 규칙)
    utm = lambda path, src: f"{site}{path}?utm_source={src}&utm_medium=social&utm_campaign=weekly&utm_content={w['id']}"
    g1 = w["gus"][0][0] if w["gus"] else None
    link_gu = lambda src: utm(f"/seoul/{w['guSlug'][g1]}/", src) if g1 in w["guSlug"] else utm("/price/", src)
    period = w["label"]
    n = w["n"]
    src_long = f"출처: 국토교통부 실거래가 공개자료(공개된 신고 기준), 한국은행 ECOS" + (f", 한국부동산원 상업용부동산 임대동향({w['vacLabel']} 조사)" if w["vac"] else "")

    def top_line(i, t):
        bits = []
        bits.append(f"대지 평당 {_man_text(t['landPy'])}" if t["landPy"] else "대지 평당가 신고 자료에 없음")
        bits.append(f"연면적 {t['ba']:,.0f}㎡" if t.get("ba") else "연면적 신고 자료에 없음")
        bits.append(f"{t['built']}년 준공" if t.get("built") else "준공연도 신고 자료에 없음")
        return f"{i}. {t['gu']} {t['dong']} {_won_eok(t['amount'])}억 원 - " + ", ".join(bits)

    k, c = w["ktb3"], w["corp"]
    rate_long = None
    if k:
        rate_long = f"국고채 3년 금리는 {int(k['date'][4:6])}월 {int(k['date'][6:])}일 기준 {k['v']:.2f}%" + (f"로 지난주보다 {_bp_long(k['bp'])}." if k["bp"] is not None else "입니다.")
        if c:
            rate_long += f" 회사채 3년(AA-)은 {c['v']:.2f}%" + (f"로 {_bp_long(c['bp'])}." if c["bp"] is not None else "입니다.")
    gus_txt = ", ".join(f"{g} {m}건" for g, m in w["gus"])
    vac_txt = ", ".join(f"{a} {v:.1f}%" for a, v in w["vac"])

    # 블로그
    if n:
        t1 = w["top"][0]
        title_a = f"서울 빌딩 거래 {n}건 새로 공개, 가장 큰 거래는 {t1['gu']} {t1['dong']} {_won_eok(t1['amount'])}억 원 ({period})"
        title_b = f"이번 주 서울 빌딩 실거래 정리: {'·'.join(g for g, _ in w['gus'])} 순으로 많았습니다" if len(w["gus"]) > 1 else f"이번 주 서울 빌딩 실거래 정리 ({period})"
    else:
        title_a = f"이번 주 서울 빌딩 실거래 정리 ({period})"
        title_b = f"서울 빌딩 거래·금리·상권 공실률 한눈에 ({period})"
    b = ["안녕하세요, 빌딩러너입니다.",
         f"{period} 국토교통부 공개 자료에서 새로 확인된 서울 상업·업무용 빌딩 실거래를 정리했습니다. 공개된 신고 기준이며, 계약은 이보다 앞선 것이 많고 신고가 늦어지면 건수는 나중에 바뀔 수 있습니다.", ""]
    if n:
        b += ["■ 이번 주 거래 건수", f"이번 주 새로 확인된 거래는 모두 {n}건입니다." + (f" 앞 주는 {w['prevN']}건이었습니다." if w["prevN"] else ""), ""]
        b += ["■ 금액이 큰 거래 " + (f"{len(w['top'])}건" if len(w["top"]) == 3 else f"(이번 주 새로 확인된 거래는 {n}건이라 모두 적습니다)")]
        b += [top_line(i + 1, t) for i, t in enumerate(w["top"])] + [""]
        b += ["■ 거래가 많았던 구", (f"{gus_txt} 순입니다." if len(w["gus"]) > 1 else f"거래가 있었던 구는 {gus_txt}입니다."), ""]
    else:
        b += [f"이번 주({period})에는 새로 확인된 서울 상업·업무용 빌딩 거래가 없습니다. 신고는 계약 뒤 30일 안에 이뤄져 공개가 늦어질 수 있어, 다음 주 정리에서 함께 다루겠습니다.", ""]
    b += ["■ 금리", rate_long or "금리는 한국은행 자료가 아직 올라오지 않아 이번 주에는 싣지 않습니다.", ""]
    b += ["■ 상권 공실률", (f"한국부동산원 {w['vacLabel']} 조사에서 공실률이 높은 상권은 {vac_txt} 순입니다. 분기마다 발표되는 자료라 이번 주에 바뀐 숫자는 아닙니다."
                        if w["vac"] else "상권 공실률은 분기마다 발표됩니다. 새 분기 자료가 나오면 정리해 드리겠습니다."), ""]
    sheet = (lambda src: utm(f"/deal-sheet/{w['sheet']}/", src)) if n and w.get("sheet") else None
    b += ["■ 더 보기"] + ([f"이번 주 거래 전체(구별·금액 순): {sheet('naverblog')}"] if sheet else []) + [f"상권별 거래와 공실률: {utm('/area/', 'naverblog')}", f"우리 동네 구별 현황: {link_gu('naverblog')}",
          f"지번으로 거래 내역 찾기: {utm('/lookup/', 'naverblog')}", "", src_long,
          FIXED_OK, "",
          f"지번이나 구별로 더 자세한 거래 내역은 CADENCE에서 바로 찾아볼 수 있습니다. {utm('/lookup/', 'naverblog')}"]
    blog = "\n".join(b)

    # 카카오
    kk = [f"[빌딩러너 주간 정리] {period}"]
    if n:
        t1 = w["top"][0]
        kk += [f"서울 상업·업무용 빌딩 거래 {n}건 새로 확인(공개된 신고 기준)", f"- 가장 큰 거래: {t1['gu']} {t1['dong']} {_won_eok(t1['amount'])}억 원", f"- 거래 많은 구: {gus_txt}"]
    else:
        kk += ["이번 주에는 새로 확인된 서울 상업·업무용 빌딩 거래가 없습니다(공개된 신고 기준)."]
    if k:
        kk += [f"- 국고채 3년 {k['v']:.2f}%({_bp_short(k['bp'])})" + (f", 회사채 3년 AA- {c['v']:.2f}%" if c else "")]
    kk += [f"자세한 내용: {sheet('kakao') if sheet else utm('/area/', 'kakao')}", "출처 국토교통부·한국은행·한국부동산원"]
    if len("\n".join(kk)) > 300 and k:
        kk = [x for x in kk if not x.startswith("- 국고채")]
    kakao = "\n".join(kk)

    # 인스타
    ig = [f"{period} 서울 빌딩 거래 {n}건 새로 확인(공개된 신고 기준)" if n else f"{period} 새로 확인된 서울 빌딩 거래 없음(공개된 신고 기준)"]
    if n:
        t1 = w["top"][0]
        ig += [f"가장 큰 거래 {t1['gu']} {t1['dong']} {_won_eok(t1['amount'])}억 원", f"거래 많은 구 {'·'.join(g for g, _ in w['gus'])}"]
    if k:
        ig += [f"국고채 3년 {k['v']:.2f}%"]
    ig += ["출처 국토교통부·한국은행·한국부동산원", "프로필 링크에서 자세히 보기"]
    tags = "#서울빌딩 #빌딩실거래 #상업용부동산 #빌딩시장 #건물주 #빌딩러너 #CADENCE #부동산데이터"
    insta_body = "\n".join(ig)
    insta = insta_body + "\n\n" + tags
    return {"titles": [title_a, title_b], "blog": blog, "kakao": kakao, "insta": insta, "instaBody": insta_body,
            "profileLink": utm("/area/", "instagram")}


def checks(t, w=None):
    out = []
    if w:
        n, p = w["n"], w["prevN"]
        spike = (p and n >= 3 * p) or (not p and n > 20)
        out.append((f"앞 주({p}건)보다 건수가 크게 많습니다. 수집이 밀렸다가 한꺼번에 잡혔을 수 있으니 확인 후 게시하세요" if spike else f"앞 주 대비 건수 정상 ({p}→{n}건)", not spike))
        big = [t_ for t_ in w["top"] if t_["amount"] >= 10000000]
        out.append(("1,000억 원 이상 거래가 있습니다. 여러 건물 일괄 거래일 수 있으니 게시 전 확인하세요" if big else "1,000억 원 이상 거래 없음", not big))
    body_blog = t["blog"].split("■ 더 보기")[0]
    for name, txt, lo, hi in (("블로그 본문(링크·출처 제외)", body_blog, 600, 900), ("카카오", t["kakao"], 0, 300), ("인스타(해시태그 제외)", t["instaBody"], 0, 150)):
        n = len(txt)
        out.append((f"{name} {n}자", lo <= n <= hi))
    allt = " ".join([t["blog"], t["kakao"], t["insta"]] + t["titles"])
    bad = [w for w in FORBIDDEN if w in allt.replace(FIXED_OK, "")]
    out.append(("금지어 없음" if not bad else "금지어: " + ", ".join(bad), not bad))
    out.append(("'공개된 신고 기준' 문구", all("공개된 신고 기준" in x for x in (t["blog"], t["kakao"], t["insta"]))))
    out.append(("변수 남김 없음", "{" not in allt))
    return out


def make_card(w, out_path, font_bold, font_reg):
    """인스타·카카오용 1080×1080 카드. 글꼴·Pillow가 없으면 만들지 않는다."""
    try:
        from PIL import Image, ImageDraw
    except Exception:
        return False
    if not font_bold(10) or not font_reg(10):
        return False
    im = Image.new("RGB", (1080, 1080), "#F4F6F5")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 1080, 16), fill="#2B3FC4")
    x = 72
    for ch in "CADENCE":
        d.text((x, 64), ch, font=font_bold(44), fill="#111518")
        x += d.textlength(ch, font=font_bold(44)) + 9
    d.text((x + 12, 78), "by 빌딩러너", font=font_reg(26), fill="#5B666C")
    d.text((72, 160), "새로 확인된 서울 빌딩 실거래", font=font_bold(56), fill="#111518")
    d.text((72, 236), w["label"] + " · 공개된 신고 기준", font=font_reg(32), fill="#5B666C")
    d.text((72, 320), f"{w['n']}건", font=font_bold(150), fill="#2B3FC4")
    y = 520
    for t in w["top"][:3]:
        line = f"{t['gu']} {t['dong']}  {_won_eok(t['amount'])}억 원"
        d.text((72, y), line, font=font_bold(40), fill="#111518")
        y += 66
    if w["gus"]:
        d.text((72, y + 16), "거래 많은 구  " + " · ".join(f"{g} {m}건" for g, m in w["gus"]), font=font_reg(32), fill="#333C42")
    k = w.get("ktb3")
    if k:
        d.text((72, y + 70), f"국고채 3년 {k['v']:.2f}%" + (f" ({_bp_short(k['bp'])})" if k["bp"] is not None else ""), font=font_reg(32), fill="#333C42")
    d.line((72, 976, 1008, 976), fill="#D6DCDB", width=2)
    d.text((72, 996), "cadence.bldgrunner.com", font=font_bold(28), fill="#111518")
    foot = "출처 국토교통부·한국은행"
    d.text((1008 - d.textlength(foot, font=font_reg(24)), 1000), foot, font=font_reg(24), fill="#5B666C")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    im.save(out_path, optimize=True)
    return True


def card_name(w):
    """소재 파일명 규칙: 프로젝트코드_처음 쓴 날짜(YYMMDD)_원고ID_v차수 (실험이 아니라 프로젝트 코드만)."""
    return f"IF_{w['end'][2:].replace('-', '')}_{w['id']}_v1.png"


def share_page(w, t, has_card):
    e = html.escape
    box = lambda label, key, txt, rows: (f'<section><h2>{e(label)}</h2><textarea id="{key}" rows="{rows}" readonly>{e(txt)}</textarea>'
                                          f'<button type="button" data-copy="{key}">복사</button></section>')
    chk = "".join(f'<li class="{"ok" if ok else "bad"}">{"✓" if ok else "✗"} {e(name)}</li>' for name, ok in checks(t, w))
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>주간 글 초안 {e(w['label'])} · CADENCE</title>
<style>body{{font:16px/1.6 system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#111;background:#fff}}
h1{{font-size:22px}}h2{{font-size:17px;margin:28px 0 8px}}textarea{{width:100%;box-sizing:border-box;font:15px/1.6 inherit;padding:10px;border:1px solid #ccc;border-radius:6px}}
button{{margin-top:6px;font:inherit;padding:8px 18px;border:0;border-radius:6px;background:#111;color:#fff}}
.note{{color:#555;font-size:14px}}ul.chk{{padding-left:18px}}.ok{{color:#1a7f37}}.bad{{color:#b4231b;font-weight:700}}img{{max-width:100%;border:1px solid #ddd}}</style></head>
<body><h1>주간 글 초안 · {e(w['label'])}</h1>
<p class="note">CADENCE가 3시간마다 자동으로 새로 만듭니다. 내용을 확인한 뒤 복사해서 올려 주세요. 이 페이지는 검색에 나오지 않습니다.</p>
<h2>자동 검사</h2><ul class="chk">{chk}</ul>
{box("네이버 블로그 제목 (둘 중 하나)", "t", chr(10).join(t["titles"]), 3)}
{box("네이버 블로그 본문", "b", t["blog"], 22)}
{box("카카오톡 채널 소식", "k", t["kakao"], 8)}
{box("인스타그램 캡션", "i", t["insta"], 8)}
<p class="note">인스타그램 프로필 링크: {e(t["profileLink"])}</p>
{f'<h2>카드 이미지</h2><p class="note">길게 눌러 저장한 뒤 인스타그램·카카오 소식에 함께 올리세요. 파일명: {e(card_name(w))}</p><img src="{e(card_name(w))}" alt="새로 확인된 서울 빌딩 실거래 카드">' if has_card else ''}
<script>document.addEventListener("click",function(ev){{var b=ev.target.closest("[data-copy]");if(!b)return;var t=document.getElementById(b.dataset.copy);
(navigator.clipboard?navigator.clipboard.writeText(t.value):Promise.reject()).then(function(){{b.textContent="복사됨";setTimeout(function(){{b.textContent="복사"}},1500)}},function(){{t.select();document.execCommand("copy");b.textContent="복사됨"}});}});</script>
</body></html>"""


def build(data, rows, areas, rent_label, gu_slug, site, out_dir, font_bold, font_reg, today):
    w = compute(data, rows, areas, rent_label, gu_slug, site, today)
    (out_dir / "data").mkdir(parents=True, exist_ok=True)
    (out_dir / "data" / "weekly.json").write_text(json.dumps(w, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    t = texts(w, site)
    share = out_dir / "share" / "weekly"
    share.mkdir(parents=True, exist_ok=True)
    has_card = make_card(w, share / card_name(w), font_bold, font_reg)
    (share / "index.html").write_text(share_page(w, t, has_card), encoding="utf-8")
    return w, t
