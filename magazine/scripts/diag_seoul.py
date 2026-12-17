"""서울시 상권분석서비스 OpenAPI 서비스명·요청인자·출력값 확인 (sample 키, 최대 5건)."""
import re
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 (CADENCE data check)"}
IDS = ["OA-22173", "OA-22175", "OA-22160", "OA-22166", "OA-15572", "OA-15577", "OA-15580", "OA-15560", "OA-22184"]


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
        return r.read().decode("utf-8", "replace")


for i in IDS:
    try:
        h = get(f"https://data.seoul.go.kr/dataList/openApiView.do?infId={i}&srvType=A")
    except Exception as e:  # noqa: BLE001
        print(i, "실패", e)
        continue
    title = re.search(r"<title>([^<]*)", h)
    t = re.sub(r"<[^>]+>", " | ", h)
    t = re.sub(r"(\s*\|\s*)+", " | ", re.sub(r"[ \t\r\n]+", " ", t))
    svc = sorted(set(re.findall(r"8088/sample/xml/([A-Za-z0-9_]+)/", h)))
    a = t.find("요청인자"); b = t.find("샘플 테스트")
    print(f"\n=== {i} {title.group(1).strip() if title else ''} 서비스: {svc}")
    print(t[a:b][:1500] if a >= 0 else t[:300])
    for s in svc[:1]:
        try:
            print("SAMPLE:", re.sub(r"\s+", " ", get(f"http://openapi.seoul.go.kr:8088/sample/json/{s}/1/2/"))[:900])
        except Exception as e:  # noqa: BLE001
            print("SAMPLE 실패", e)
