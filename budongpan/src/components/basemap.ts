// 배경 지도 한 벌: 카카오맵 키가 있으면 카카오맵, 없으면(개발·테스트) 브이월드/OSM 위의 Leaflet.
// 화면 코드는 이 파일의 BaseMap 만 쓰고, 어떤 지도인지 몰라도 되게 해 둡니다.
// 줌은 모두 웹 지도 표준 단계(클수록 가까이, 17 ≈ 골목·필지)로 맞춥니다. 카카오 레벨은 20 - 줌.
import type { Config } from "../api";

export type LatLng = [number, number];
export type Bounds = { s: number; w: number; n: number; e: number };
export type Handle = { remove(): void };
export type ShapeStyle = { color: string; weight?: number; fill?: string; fillOpacity?: number };

export interface BaseMap {
  kind: "kakao" | "leaflet";
  setView(c: LatLng, zoom: number): void;
  panTo(c: LatLng): void;
  center(): LatLng;
  zoom(): number;
  bounds(): Bounds;
  fit(points: LatLng[], opts?: { padding?: number; maxZoom?: number }): void;
  onMoveEnd(fn: () => void): void;
  onClick(fn: (lat: number, lng: number) => void): void;
  /** html 의 기준점이 좌표에 오도록 놓습니다 (가격 핀은 CSS 로 위로 올려 둠) */
  addHtml(c: LatLng, html: string, opts?: { onClick?: () => void; z?: number; title?: string }): Handle;
  addCircle(c: LatLng, radiusPx: number, style: ShapeStyle): Handle;
  addGeoJSON(geom: unknown, style: ShapeStyle): Handle;
  relayout(): void;
  destroy(): void;
}

export type MapOpts = {
  center: LatLng; zoom: number; interactive?: boolean; dragging?: boolean; scrollZoom?: boolean; zoomButtons?: boolean;
  /** 카카오맵: "지적·용도지역" 켜고 끄는 버튼 (기본은 꺼짐, 마지막 선택을 기억) */
  cadastreToggle?: boolean;
};

export const SEOUL: LatLng = [37.5036, 127.03];
const CADASTRE_ZOOM = 17; // 이보다 가까우면 지적 경계를 겹쳐 보여 줌

export async function createBaseMap(el: HTMLElement, config: Config | null, o: MapOpts): Promise<BaseMap> {
  if (config?.kakaoMapKey) {
    try {
      return await kakaoMap(el, config.kakaoMapKey, o);
    } catch (e) {
      console.warn("카카오맵을 못 불러와 기본 지도로 보여 줘요", e);
      el.innerHTML = "";
    }
  }
  return leafletMap(el, config, o);
}

// 확대·축소 버튼 (두 지도 모두 같은 모양)
function zoomButtons(el: HTMLElement, zoomBy: (d: number) => void) {
  const box = document.createElement("div");
  box.className = "zoom-btns";
  box.innerHTML = '<button type="button" aria-label="확대">+</button><button type="button" aria-label="축소">−</button>';
  const [plus, minus] = box.querySelectorAll("button");
  const stop = (e: Event) => e.stopPropagation();
  box.addEventListener("mousedown", stop);
  box.addEventListener("dblclick", stop);
  box.addEventListener("click", stop);
  plus.addEventListener("click", () => zoomBy(1));
  minus.addEventListener("click", () => zoomBy(-1));
  el.appendChild(box);
  return box;
}

function rings(geom: unknown): LatLng[][][] {
  const g = geom as { type?: string; coordinates?: unknown; geometries?: unknown[]; geometry?: unknown; features?: unknown[] };
  if (!g || typeof g !== "object") return [];
  const ll = (r: number[][]) => r.map(([x, y]) => [y, x] as LatLng);
  if (g.type === "Polygon") return [(g.coordinates as number[][][]).map(ll)];
  if (g.type === "MultiPolygon") return (g.coordinates as number[][][][]).map((p) => p.map(ll));
  if (g.type === "Feature") return rings(g.geometry);
  if (g.type === "FeatureCollection") return (g.features || []).flatMap(rings);
  if (g.type === "GeometryCollection") return (g.geometries || []).flatMap(rings);
  return [];
}

// ---------------- 카카오맵 ----------------
/* eslint-disable @typescript-eslint/no-explicit-any */
let kakaoReady: Promise<any> | null = null;
function loadKakao(key: string): Promise<any> {
  const w = window as any;
  if (w.kakao?.maps?.LatLng) return Promise.resolve(w.kakao);
  kakaoReady ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    s.async = true;
    const t = window.setTimeout(() => reject(new Error("timeout")), 8000);
    s.onload = () => {
      if (!w.kakao?.maps?.load) return reject(new Error("no kakao"));
      w.kakao.maps.load(() => {
        window.clearTimeout(t);
        resolve(w.kakao);
      });
    };
    s.onerror = () => {
      window.clearTimeout(t);
      reject(new Error("load failed"));
    };
    document.head.appendChild(s);
  }).catch((e) => {
    kakaoReady = null; // 다음 화면에서 다시 시도
    throw e;
  });
  return kakaoReady;
}

const toLevel = (zoom: number) => Math.min(14, Math.max(1, Math.round(20 - zoom)));
const toZoom = (level: number) => 20 - level;

async function kakaoMap(el: HTMLElement, key: string, o: MapOpts): Promise<BaseMap> {
  const kakao = await loadKakao(key);
  const km = kakao.maps;
  const P = (c: LatLng) => new km.LatLng(c[0], c[1]);
  const interactive = o.interactive !== false;
  const map = new km.Map(el, {
    center: P(o.center),
    level: toLevel(o.zoom),
    draggable: interactive && o.dragging !== false,
    scrollwheel: interactive && o.scrollZoom !== false,
    disableDoubleClickZoom: !interactive,
    keyboardShortcuts: false,
  });
  if (!interactive) map.setZoomable(false);
  map.setMaxLevel(13);
  el.classList.add("bm-kakao");
  if (interactive && o.zoomButtons !== false) zoomButtons(el, (d) => map.setLevel(map.getLevel() - d, { animate: true }));

  // 지적편집도(필지 경계 + 용도지역 색): 버튼으로 켜고 끔. 색이 진해서 기본은 꺼 둠
  if (interactive && o.cadastreToggle) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "layer-btn";
    btn.innerHTML = '<span class="sw" aria-hidden="true"></span>지적·용도지역';
    const set = (onNow: boolean) => {
      btn.classList.toggle("on", onNow);
      btn.setAttribute("aria-pressed", String(onNow));
      if (onNow) map.addOverlayMapTypeId(km.MapTypeId.USE_DISTRICT);
      else map.removeOverlayMapTypeId(km.MapTypeId.USE_DISTRICT);
      try { localStorage.setItem("bp_cadastre", onNow ? "1" : "0"); } catch { /* 저장 못 해도 괜찮아요 */ }
    };
    for (const ev of ["mousedown", "dblclick", "touchstart"]) btn.addEventListener(ev, (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      set(!btn.classList.contains("on"));
    });
    el.appendChild(btn);
    let saved = false;
    try { saved = localStorage.getItem("bp_cadastre") === "1"; } catch { /* 없음 */ }
    if (saved) set(true);
  }

  const listeners: [unknown, string, unknown][] = [];
  const on = (target: unknown, ev: string, fn: unknown) => {
    km.event.addListener(target, ev, fn);
    listeners.push([target, ev, fn]);
  };

  return {
    kind: "kakao",
    setView: (c, z) => {
      map.setLevel(toLevel(z));
      map.setCenter(P(c));
    },
    panTo: (c) => map.panTo(P(c)),
    center: () => {
      const c = map.getCenter();
      return [c.getLat(), c.getLng()];
    },
    zoom: () => toZoom(map.getLevel()),
    bounds: () => {
      const b = map.getBounds();
      const sw = b.getSouthWest(), ne = b.getNorthEast();
      return { s: sw.getLat(), w: sw.getLng(), n: ne.getLat(), e: ne.getLng() };
    },
    fit: (pts, f = {}) => {
      if (!pts.length) return;
      const b = new km.LatLngBounds();
      pts.forEach((p) => b.extend(P(p)));
      const pad = f.padding ?? 40;
      map.setBounds(b, pad, pad, pad, pad);
      if (f.maxZoom != null && toZoom(map.getLevel()) > f.maxZoom) map.setLevel(toLevel(f.maxZoom));
    },
    onMoveEnd: (fn) => on(map, "idle", fn),
    onClick: (fn) => on(map, "click", (e: any) => fn(e.latLng.getLat(), e.latLng.getLng())),
    addHtml: (c, html, opts = {}) => {
      const box = document.createElement("div");
      box.className = "pin-icon";
      box.innerHTML = html;
      if (opts.title) box.title = opts.title;
      if (opts.onClick) {
        box.style.cursor = "pointer";
        box.setAttribute("role", "button");
        box.tabIndex = 0;
        const go = (e: Event) => {
          e.stopPropagation();
          opts.onClick!();
        };
        box.addEventListener("click", go);
        box.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && go(e));
      }
      const ov = new km.CustomOverlay({ position: P(c), content: box, xAnchor: 0, yAnchor: 0, zIndex: opts.z ?? 1, clickable: !!opts.onClick });
      ov.setMap(map);
      return { remove: () => ov.setMap(null) };
    },
    addCircle: (c, r, s) => {
      // 화면에서 같은 크기로 보이는 점: 작은 html 원으로
      const dot = document.createElement("div");
      dot.className = "map-dot";
      Object.assign(dot.style, {
        width: `${r * 2}px`, height: `${r * 2}px`, marginLeft: `${-r}px`, marginTop: `${-r}px`,
        borderColor: s.color, borderWidth: `${s.weight ?? 3}px`, background: hexA(s.fill || s.color, s.fillOpacity ?? 0.25),
      });
      const ov = new km.CustomOverlay({ position: P(c), content: dot, xAnchor: 0, yAnchor: 0, zIndex: 3 });
      ov.setMap(map);
      return { remove: () => ov.setMap(null) };
    },
    addGeoJSON: (geom, s) => {
      const polys = rings(geom).map((poly) =>
        new km.Polygon({
          map,
          path: poly.map((ring) => ring.map(P)),
          strokeWeight: s.weight ?? 3,
          strokeColor: s.color,
          strokeOpacity: 1,
          fillColor: s.fill || s.color,
          fillOpacity: s.fillOpacity ?? 0.15,
          zIndex: 2,
        }),
      );
      return { remove: () => polys.forEach((p) => p.setMap(null)) };
    },
    relayout: () => map.relayout(),
    destroy: () => {
      for (const [t, ev, fn] of listeners) km.event.removeListener(t, ev, fn);
      el.innerHTML = "";
      el.classList.remove("bm-kakao");
    },
  };
}

function hexA(hex: string, a: number) {
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})` : hex;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------------- Leaflet (키가 없을 때) ----------------
async function leafletMap(el: HTMLElement, config: Config | null, o: MapOpts): Promise<BaseMap> {
  const { default: L } = await import("leaflet");
  await import("leaflet/dist/leaflet.css");
  const interactive = o.interactive !== false;
  const map = L.map(el, {
    zoomControl: false,
    attributionControl: true,
    dragging: interactive && o.dragging !== false,
    scrollWheelZoom: interactive && o.scrollZoom !== false,
    doubleClickZoom: interactive,
    touchZoom: interactive,
    boxZoom: interactive,
    keyboard: interactive,
  }).setView(o.center, o.zoom);
  if (interactive && o.zoomButtons !== false) zoomButtons(el, (d) => map.setZoom(map.getZoom() + d));
  const key = config?.vworldKey;
  if (key) {
    L.tileLayer(`https://api.vworld.kr/req/wmts/1.0.0/${key}/Base/{z}/{y}/{x}.png`, {
      maxZoom: 19,
      minZoom: 6,
      attribution: '&copy; <a href="https://www.vworld.kr" target="_blank" rel="noreferrer">브이월드</a>',
    }).addTo(map);
    const cadLayer = L.tileLayer.wms("https://api.vworld.kr/req/wms", {
      layers: "lp_pa_cbnd_bubun,lp_pa_cbnd_bonbun",
      styles: "lp_pa_cbnd_bubun_line,lp_pa_cbnd_bonbun_line",
      format: "image/png",
      transparent: true,
      version: "1.3.0",
      // @ts-expect-error 브이월드 WMS 는 key 파라미터를 받습니다
      key,
      minZoom: CADASTRE_ZOOM,
      maxZoom: 19,
    });
    const toggle = () => (map.getZoom() >= CADASTRE_ZOOM ? cadLayer.addTo(map) : cadLayer.remove());
    map.on("zoomend", toggle);
    toggle();
  } else {
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
  }
  const style = (s: ShapeStyle) => ({ color: s.color, weight: s.weight ?? 3, fillColor: s.fill || s.color, fillOpacity: s.fillOpacity ?? 0.15 });

  return {
    kind: "leaflet",
    setView: (c, z) => void map.setView(c, z),
    panTo: (c) => void map.panTo(c),
    center: () => {
      const c = map.getCenter();
      return [c.lat, c.lng];
    },
    zoom: () => map.getZoom(),
    bounds: () => {
      const b = map.getBounds();
      return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() };
    },
    fit: (pts, f = {}) => {
      if (!pts.length) return;
      const pad = f.padding ?? 40;
      map.fitBounds(L.latLngBounds(pts), { padding: [pad, pad], maxZoom: f.maxZoom });
    },
    onMoveEnd: (fn) => void map.on("moveend", fn),
    onClick: (fn) => void map.on("click", (e: L.LeafletMouseEvent) => fn(e.latlng.lat, e.latlng.lng)),
    addHtml: (c, html, opts = {}) => {
      const m = L.marker(c, {
        icon: L.divIcon({ className: "pin-icon", html, iconSize: [0, 0] }),
        zIndexOffset: (opts.z ?? 0) * 100,
        interactive: !!opts.onClick,
        keyboard: !!opts.onClick,
        title: opts.title,
      });
      if (opts.onClick) m.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        opts.onClick!();
      });
      m.addTo(map);
      return { remove: () => void m.remove() };
    },
    addCircle: (c, r, s) => {
      const m = L.circleMarker(c, { radius: r, ...style({ fillOpacity: 0.25, ...s }), interactive: false }).addTo(map);
      return { remove: () => void m.remove() };
    },
    addGeoJSON: (geom, s) => {
      const g = L.geoJSON(geom as never, { style: style(s), interactive: false }).addTo(map);
      return { remove: () => void g.remove() };
    },
    relayout: () => void map.invalidateSize(),
    destroy: () => void map.remove(),
  };
}
