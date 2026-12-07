import { Hono } from "hono";
import { type AppEnv, type Env, clientIp, fail, isDev, rateLimit, sha256 } from "../lib/util";

// 필지 정보: 지도에서 누른 곳의 필지를 찾아 용도지역·접한 도로·면적(토지이음 토지특성)과 사용승인(건축물대장)을 돌려줍니다.
//   VWORLD_KEY: 브이월드(국토교통부 공간정보 오픈플랫폼) 인증키. 필지 경계·토지특성·주소 검색
//   DATA_GO_KR_KEY: 공공데이터포털 키 (건축HUB 건축물대장). CADENCE 매거진과 같은 키
// 키가 없으면 configured: false 를 돌려주고, DEV_MODE 에서는 예시 값을 돌려줍니다.

const r = new Hono<AppEnv>();

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};
const asList = <T,>(x: T | T[] | undefined): T[] => (!x ? [] : Array.isArray(x) ? x : [x]);

type Parcel = {
  configured: boolean;
  demo?: boolean;
  pnu?: string;
  address?: string;
  dong?: string;
  jimok?: string | null;
  area?: number | null;
  zoning?: string | null;
  zoning2?: string | null;
  road?: string | null;
  landUse?: string | null;
  officialPrice?: number | null;
  officialYear?: string | null;
  buildings?: { name: string; use: string; totalArea: number | null; floorsAbove: number | null; floorsBelow: number | null; approved: string }[];
  geometry?: unknown;
  errors?: string[];
};

async function vworldParcel(env: Env, lat: number, lng: number) {
  const q = new URLSearchParams({
    service: "data", request: "GetFeature", data: "LP_PA_CBND_BUBUN", key: env.VWORLD_KEY!, domain: env.VWORLD_DOMAIN || "",
    geomFilter: `POINT(${lng} ${lat})`, geometry: "true", attribute: "true", crs: "EPSG:4326", format: "json", size: "1",
  });
  const res = await fetch("https://api.vworld.kr/req/data?" + q);
  const j = (await res.json()) as { response?: { status?: string; error?: { text?: string }; result?: { featureCollection?: { features?: { properties: Record<string, string>; geometry: unknown }[] } } } };
  if (j.response?.status === "NOT_FOUND") return null;
  if (j.response?.status !== "OK") throw new Error("vworld parcel: " + (j.response?.error?.text || j.response?.status || res.status));
  return j.response.result?.featureCollection?.features?.[0] ?? null;
}

async function vworldLandChar(env: Env, pnu: string) {
  const year = new Date(Date.now() + 9 * 3600e3).getUTCFullYear();
  for (const y of [year, year - 1, year - 2]) {
    const q = new URLSearchParams({ key: env.VWORLD_KEY!, domain: env.VWORLD_DOMAIN || "", pnu, stdrYear: String(y), format: "json", numOfRows: "1", pageNo: "1" });
    const res = await fetch("https://api.vworld.kr/ned/data/getLandCharacteristics?" + q);
    const j = (await res.json().catch(() => null)) as { landCharacteristicss?: { field?: Record<string, string>[] } } | null;
    const f = j?.landCharacteristicss?.field?.[0];
    if (f) return f;
  }
  return null;
}

async function hubTitles(env: Env, pnu: string) {
  const q = new URLSearchParams({
    serviceKey: env.DATA_GO_KR_KEY!, _type: "json", numOfRows: "30", pageNo: "1",
    sigunguCd: pnu.slice(0, 5), bjdongCd: pnu.slice(5, 10), platGbCd: pnu[10] === "2" ? "1" : "0", bun: pnu.slice(11, 15), ji: pnu.slice(15, 19),
  });
  const res = await fetch("https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?" + q, { headers: { Accept: "application/json" } });
  const text = await res.text();
  let j: { response?: { header?: { resultCode?: string; resultMsg?: string }; body?: { items?: { item?: Record<string, string> | Record<string, string>[] } } } };
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`건축물대장 ${res.status}`);
  }
  const h = j.response?.header;
  if (h?.resultCode && h.resultCode !== "00") throw new Error(`건축물대장 ${h.resultCode} ${h.resultMsg || ""}`);
  return asList(j.response?.body?.items?.item).map((it) => ({
    name: (it.bldNm || it.dongNm || "").trim(),
    use: it.mainPurpsCdNm || "",
    totalArea: num(it.totArea),
    floorsAbove: num(it.grndFlrCnt),
    floorsBelow: num(it.ugrndFlrCnt),
    approved: String(it.useAprDay || "").trim().replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
  }));
}

function demoParcel(lat: number, lng: number): Parcel {
  const d = 0.00018;
  return {
    configured: false,
    demo: true,
    pnu: "1168010100107370000",
    address: "예시) 서울특별시 강남구 역삼동 737",
    dong: "역삼동",
    jimok: "대",
    area: 661.2,
    zoning: "일반상업지역",
    zoning2: null,
    road: "광대로한면",
    landUse: "업무용",
    officialPrice: 61_250_000,
    officialYear: "2026",
    buildings: [{ name: "예시빌딩", use: "업무시설", totalArea: 5210.4, floorsAbove: 12, floorsBelow: 3, approved: "2003-05-20" }],
    geometry: { type: "Polygon", coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] },
    errors: ["키가 없어 예시 값을 보여 줘요 (DEV_MODE)"],
  };
}

// 건축물대장만 (브이월드 조회는 브라우저에서 함: src/vworld.ts)
r.get("/info", async (c) => {
  const pnu = c.req.query("pnu") || "";
  if (!/^\d{19}$/.test(pnu)) fail(400, "bad_pnu", "필지 번호가 올바르지 않아요");
  await rateLimit(c, "parcel", await sha256(clientIp(c)), 120, 10);
  if (!c.env.DATA_GO_KR_KEY) return c.json({ buildings: [], errors: ["건축물대장: 키 없음"] });
  const cacheKey = new Request(`https://cache.budongpan/parcel-info/${pnu}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, hit);
  try {
    const buildings = await hubTitles(c.env, pnu);
    const res = c.json({ buildings, errors: [] });
    const toCache = res.clone();
    const h = new Headers(toCache.headers);
    h.set("Cache-Control", "public, max-age=86400");
    c.executionCtx.waitUntil(cache.put(cacheKey, new Response(toCache.body, { headers: h })));
    return res;
  } catch (e) {
    return c.json({ buildings: [], errors: [String((e as Error).message || e)] });
  }
});

// 좌표로 필지 전체 정보 (브이월드 키가 없을 때 개발용 예시, 또는 국내 서버에서 돌 때)
r.get("/", async (c) => {
  const lat = Number(c.req.query("lat"));
  const lng = Number(c.req.query("lng"));
  if (!(lat > 33 && lat < 39 && lng > 124 && lng < 132)) fail(400, "bad_point", "국내 위치를 눌러 주세요");
  await rateLimit(c, "parcel", await sha256(clientIp(c)), 120, 10);
  if (!c.env.VWORLD_KEY) {
    if (isDev(c.env)) return c.json(demoParcel(lat, lng));
    return c.json({ configured: false } satisfies Parcel);
  }
  const cacheKey = new Request(`https://cache.budongpan/parcel/${lat.toFixed(6)},${lng.toFixed(6)}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, hit);

  const out: Parcel = { configured: true, errors: [] };
  const f = await vworldParcel(c.env, lat, lng);
  if (!f) return c.json({ configured: true, notFound: true });
  const pnu = f.properties.pnu;
  out.pnu = pnu;
  out.address = f.properties.addr;
  // "서울특별시 강남구 역삼동 737-1" → 역삼동 (실거래 자료의 법정동 이름과 맞추기)
  const toks = (f.properties.addr || "").split(/\s+/);
  out.dong = toks.length >= 2 ? toks[toks.length - 2] : undefined;
  out.geometry = f.geometry;
  out.officialPrice = num(f.properties.jiga);
  out.officialYear = f.properties.gosi_year || null;
  await Promise.all([
    vworldLandChar(c.env, pnu)
      .then((lc) => {
        if (!lc) return;
        out.jimok = lc.lndcgrCodeNm || null;
        out.area = num(lc.lndpclAr);
        out.zoning = lc.prposArea1Nm || null;
        out.zoning2 = lc.prposArea2Nm && lc.prposArea2Nm !== "지정되지않음" ? lc.prposArea2Nm : null;
        out.road = lc.roadSideCodeNm || null;
        out.landUse = lc.ladUseSittnNm || null;
        out.officialPrice = num(lc.pblntfPclnd) ?? out.officialPrice;
        out.officialYear = lc.stdrYear || out.officialYear;
      })
      .catch((e) => out.errors!.push("토지특성: " + String(e.message || e))),
    c.env.DATA_GO_KR_KEY
      ? hubTitles(c.env, pnu).then((b) => (out.buildings = b)).catch((e) => out.errors!.push(String(e.message || e)))
      : Promise.resolve(out.errors!.push("건축물대장: 키 없음")),
  ]);
  const res = c.json(out);
  if (!out.errors!.length) {
    const toCache = res.clone();
    const h = new Headers(toCache.headers);
    h.set("Cache-Control", "public, max-age=86400");
    c.executionCtx.waitUntil(cache.put(cacheKey, new Response(toCache.body, { headers: h })));
  }
  return res;
});

// 주소 검색 (지번·도로명) → 좌표
export const geocode = new Hono<AppEnv>();
geocode.get("/", async (c) => {
  const q = (c.req.query("q") || "").trim().slice(0, 80);
  if (q.length < 2) return c.json({ items: [] });
  await rateLimit(c, "geocode", await sha256(clientIp(c)), 60, 10);
  if (!c.env.VWORLD_KEY) return c.json({ items: [], configured: false });
  const items: { label: string; lat: number; lng: number }[] = [];
  for (const category of ["parcel", "road"]) {
    const p = new URLSearchParams({
      service: "search", request: "search", version: "2.0", crs: "EPSG:4326", size: "8", page: "1", query: q,
      type: "address", category, format: "json", errorformat: "json", key: c.env.VWORLD_KEY, domain: c.env.VWORLD_DOMAIN || "",
    });
    const res = await fetch("https://api.vworld.kr/req/search?" + p);
    const j = (await res.json().catch(() => null)) as { response?: { result?: { items?: { address: { parcel?: string; road?: string }; point: { x: string; y: string } }[] } } } | null;
    for (const it of j?.response?.result?.items ?? []) {
      items.push({ label: (category === "parcel" ? it.address.parcel : it.address.road) || "", lat: Number(it.point.y), lng: Number(it.point.x) });
    }
    if (items.length) break;
  }
  return c.json({ items, configured: true });
});

export default r;
