import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Config, ListingSummary } from "../api";
import { formatManwon } from "../../shared/constants";

export const SEOUL: L.LatLngTuple = [37.5036, 127.0300];

// 배경 지도: 브이월드 키가 있으면 브이월드(국내 지도·지적도), 없으면 OpenStreetMap (개발용)
export function createMap(el: HTMLElement, config: Config | null, opts: L.MapOptions = {}) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, ...opts });
  L.control.zoom({ position: "bottomleft" }).addTo(map); // 오른쪽은 필지 패널이 열리는 자리
  const key = config?.vworldKey;
  if (key) {
    L.tileLayer(`https://api.vworld.kr/req/wmts/1.0.0/${key}/Base/{z}/{y}/{x}.png`, {
      maxZoom: 19,
      minZoom: 6,
      attribution: '&copy; <a href="https://www.vworld.kr" target="_blank" rel="noreferrer">브이월드</a>',
    }).addTo(map);
    // 지적도 (필지 경계): 가까이 확대했을 때만
    const cad = L.tileLayer.wms("https://api.vworld.kr/req/wms", {
      layers: "lp_pa_cbnd_bubun,lp_pa_cbnd_bonbun",
      styles: "lp_pa_cbnd_bubun_line,lp_pa_cbnd_bonbun_line",
      format: "image/png",
      transparent: true,
      version: "1.3.0",
      // @ts-expect-error 브이월드 WMS 는 key 파라미터를 받습니다
      key,
      minZoom: 17,
      maxZoom: 19,
    });
    const toggle = () => (map.getZoom() >= 17 ? cad.addTo(map) : cad.remove());
    map.on("zoomend", toggle);
    toggle();
  } else {
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
  }
  return map;
}

// 지도 위 가격 핀 (지도 화면·첫 화면 공통)
export function pinHtml(l: Pick<ListingSummary, "deal_type" | "price" | "monthly_rent" | "is_stay">, on = false) {
  const label =
    l.deal_type === "sale" ? formatManwon(l.price)
    : l.deal_type === "jeonse" ? `전세 ${formatManwon(l.price)}`
    : `${formatManwon(l.price)}/${formatManwon(l.monthly_rent)}`;
  return `<span class="price-pin${l.is_stay ? " stay" : ""}${on ? " on" : ""}">${label.replace(/</g, "")}</span>`;
}
