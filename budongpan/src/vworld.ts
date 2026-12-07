// 브이월드 조회는 이용자 브라우저에서 직접 합니다.
//   브이월드는 해외 IP 접속을 막는데, Cloudflare 서버가 브이월드를 부르면 해외로 잡혀 막힙니다 (2026-12-07 운영에서 확인).
//   한국 이용자 브라우저는 국내 IP 라 되고, 웹사이트용 인증키는 원래 브라우저에서 쓰는 키입니다 (서비스 URL 로 제한).
//   브이월드는 다른 사이트에서의 fetch(CORS)를 막아서 JSONP(script 태그 + callback)로 부릅니다.
// 건축물대장(공공데이터포털)은 해외에서도 되므로 서버(/api/parcel/info)에서 받습니다.
import { api, qs, type Config, type Parcel } from "./api";

let seq = 0;
export function jsonp<T>(url: string, timeout = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const name = `__vw_${Date.now().toString(36)}_${seq++}`;
    const w = window as unknown as Record<string, unknown>;
    const s = document.createElement("script");
    const finish = () => {
      window.clearTimeout(t);
      w[name] = () => undefined; // 늦게 온 응답이 오류를 내지 않게
      s.remove();
    };
    const t = window.setTimeout(() => {
      finish();
      reject(new Error("브이월드 응답이 없어요"));
    }, timeout);
    w[name] = (data: T) => {
      finish();
      resolve(data);
    };
    s.onerror = () => {
      finish();
      reject(new Error("브이월드에 연결하지 못했어요"));
    };
    s.src = url + (url.includes("?") ? "&" : "?") + "callback=" + name;
    document.head.appendChild(s);
  });
}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};

type Feature = { properties: Record<string, string>; geometry: Parcel["geometry"] };
type DataRes = { response?: { status?: string; error?: { text?: string }; result?: { featureCollection?: { features?: Feature[] } } } };

function dataUrl(key: string, layer: string, lat: number, lng: number, geometry: boolean, size = 1) {
  return "https://api.vworld.kr/req/data?" + new URLSearchParams({
    service: "data", request: "GetFeature", data: layer, key, domain: location.origin,
    geomFilter: `POINT(${lng} ${lat})`, geometry: String(geometry), attribute: "true", crs: "EPSG:4326", format: "json", size: String(size),
  });
}

async function features(key: string, layer: string, lat: number, lng: number, geometry: boolean, size = 1) {
  const j = await jsonp<DataRes>(dataUrl(key, layer, lat, lng, geometry, size));
  const st = j.response?.status;
  if (st === "NOT_FOUND") return [];
  if (st !== "OK") {
    const t = j.response?.error?.text || st || "응답 오류";
    console.error("브이월드:", t);
    // 키·도메인 설정 문제는 이용자가 고칠 수 없으니 안내만
    throw new Error(/인증키|KEY|DOMAIN/i.test(t) ? "필지 정보 서비스를 점검하고 있어요. 잠시 뒤 다시 눌러 주세요." : "브이월드: " + t);
  }
  return j.response?.result?.featureCollection?.features ?? [];
}

// 토지특성 (지목·면적·용도지역·도로·이용상황·공시지가)
async function landChar(key: string, pnu: string) {
  const year = new Date().getFullYear();
  for (const y of [year, year - 1]) {
    const url = "https://api.vworld.kr/ned/data/getLandCharacteristics?" + new URLSearchParams({
      key, domain: location.origin, pnu, stdrYear: String(y), format: "json", numOfRows: "1", pageNo: "1",
    });
    const j = await jsonp<{ landCharacteristicss?: { field?: Record<string, string>[] } }>(url, 5000);
    const f = j?.landCharacteristicss?.field?.[0];
    if (f) return f;
  }
  return null;
}

// 경계 좌표로 대략의 면적(㎡). 토지특성을 못 받았을 때만 씀
export function polygonArea(geom: unknown): number | null {
  const g = geom as { type?: string; coordinates?: unknown } | null;
  if (!g?.coordinates) return null;
  const polys = (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []) as number[][][][];
  let total = 0;
  for (const poly of polys) {
    poly.forEach((ring, i) => {
      if (ring.length < 3) return;
      const lat0 = (ring.reduce((s, p) => s + p[1], 0) / ring.length) * (Math.PI / 180);
      const kx = 111320 * Math.cos(lat0), ky = 110574;
      let a = 0;
      for (let k = 0; k < ring.length; k++) {
        const [x1, y1] = ring[k], [x2, y2] = ring[(k + 1) % ring.length];
        a += x1 * kx * (y2 * ky) - x2 * kx * (y1 * ky);
      }
      total += (i === 0 ? 1 : -1) * Math.abs(a / 2);
    });
  }
  return total > 0 ? Math.round(total * 10) / 10 : null;
}

// "서울특별시 강남구 역삼동 737-1" → 역삼동 (실거래 자료의 법정동 이름과 맞추기)
const dongOf = (addr: string) => {
  const t = addr.trim().split(/\s+/);
  return t.length >= 2 ? t[t.length - 2] : undefined;
};

export async function fetchParcel(config: Config | null, lat: number, lng: number): Promise<Parcel> {
  const key = config?.vworldKey;
  // 키가 없으면 서버 (개발 모드 예시 값 또는 "키 연결 전")
  if (!key) return api.get<Parcel>(`/parcel${qs({ lat: lat.toFixed(7), lng: lng.toFixed(7) })}`);

  const [f] = await features(key, "LP_PA_CBND_BUBUN", lat, lng, true);
  if (!f) return { configured: true, notFound: true };
  const p = f.properties;
  const out: Parcel = {
    configured: true,
    pnu: p.pnu,
    address: p.addr,
    dong: dongOf(p.addr || ""),
    geometry: f.geometry,
    officialPrice: num(p.jiga),
    officialYear: p.gosi_year || null,
    jimok: (p.jibun || "").match(/[가-힣]+$/)?.[0] || null, // "737 대" → 대
    errors: [],
  };
  await Promise.all([
    landChar(key, p.pnu)
      .then((lc) => {
        if (!lc) return;
        out.jimok = lc.lndcgrCodeNm || out.jimok;
        out.area = num(lc.lndpclAr);
        out.zoning = lc.prposArea1Nm || null;
        out.zoning2 = lc.prposArea2Nm && lc.prposArea2Nm !== "지정되지않음" ? lc.prposArea2Nm : null;
        out.road = lc.roadSideCodeNm || null;
        out.landUse = lc.ladUseSittnNm || null;
        out.officialPrice = num(lc.pblntfPclnd) ?? out.officialPrice;
        out.officialYear = lc.stdrYear || out.officialYear;
      })
      .catch(() => undefined),
    // 용도지역은 도시지역 용도지역 도면에서도 받아 둠 (토지특성이 안 될 때 대비)
    features(key, "LT_C_UQ111", lat, lng, false, 3)
      .then((fs) => {
        const names = fs.map((x) => x.properties.uname || Object.values(x.properties).find((v) => /지역$/.test(String(v))) || "").filter(Boolean);
        if (names.length) out.zoning = out.zoning || names[0];
      })
      .catch(() => undefined),
    api
      .get<{ buildings: Parcel["buildings"]; errors: string[] }>(`/parcel/info${qs({ pnu: p.pnu })}`)
      .then((r) => {
        out.buildings = r.buildings;
        out.errors!.push(...r.errors);
      })
      .catch((e) => out.errors!.push("건축물대장: " + (e as Error).message)),
  ]);
  if (!out.area) {
    const a = polygonArea(out.geometry);
    if (a) {
      out.area = a;
      out.areaApprox = true;
    }
  }
  return out;
}

export async function geocode(config: Config | null, q: string): Promise<{ label: string; lat: number; lng: number }[]> {
  const key = config?.vworldKey;
  if (!key) return (await api.get<{ items: { label: string; lat: number; lng: number }[] }>(`/geocode${qs({ q })}`)).items;
  const items: { label: string; lat: number; lng: number }[] = [];
  for (const category of ["parcel", "road"]) {
    const url = "https://api.vworld.kr/req/search?" + new URLSearchParams({
      service: "search", request: "search", version: "2.0", crs: "EPSG:4326", size: "8", page: "1", query: q,
      type: "address", category, format: "json", errorformat: "json", key, domain: location.origin,
    });
    const j = await jsonp<{ response?: { result?: { items?: { address: { parcel?: string; road?: string }; point: { x: string; y: string } }[] } } }>(url);
    for (const it of j?.response?.result?.items ?? []) {
      items.push({ label: (category === "parcel" ? it.address.parcel : it.address.road) || "", lat: Number(it.point.y), lng: Number(it.point.x) });
    }
    if (items.length) break;
  }
  return items;
}
