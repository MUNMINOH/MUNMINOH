// 첫 화면 오른쪽의 실제 지도: 지금 올라온 매물 가격 핀을 그대로 보여 줍니다 (꾸민 그림이 아니라 진짜 화면)
import L from "leaflet";
import { useEffect, useRef } from "react";
import type { ListingSummary } from "../api";
import { useAuth } from "../auth";
import { SEOUL, createMap, pinHtml } from "./mapbase";

export default function HomeMap({ listings }: { listings: ListingSummary[] }) {
  const { config } = useAuth();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || !config) return;
    const map = createMap(el.current, config, {
      dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false,
    }).setView(SEOUL, 14);
    map.zoomControl?.remove();
    el.current.querySelector(".leaflet-control-zoom")?.remove();
    const pts = listings.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng));
    for (const l of pts) {
      L.marker([l.lat, l.lng], { icon: L.divIcon({ className: "pin-icon", html: pinHtml(l), iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(map);
    }
    // 매물이 가장 몰린 동네만 보여 줌 (전국을 다 담으면 핀이 겹쳐 안 읽혀요)
    if (pts.length) {
      const med = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
      const cLat = med(pts.map((l) => l.lat)), cLng = med(pts.map((l) => l.lng));
      const near = pts.filter((l) => Math.abs(l.lat - cLat) < 0.03 && Math.abs(l.lng - cLng) < 0.04);
      map.fitBounds(L.latLngBounds((near.length ? near : pts).map((l) => [l.lat, l.lng] as L.LatLngTuple)), { padding: [60, 60], maxZoom: 15 });
    }
    // 이 지도를 눌러 지도 화면으로 가면 같은 자리에서 시작
    const box = el.current.parentElement;
    const save = () => {
      const c = map.getCenter();
      sessionStorage.setItem("bp_map_view", JSON.stringify({ c: [c.lat, c.lng], z: Math.max(map.getZoom(), 14) }));
    };
    box?.addEventListener("click", save, true);
    return () => {
      box?.removeEventListener("click", save, true);
      map.remove();
    };
  }, [config, listings]);
  return <div ref={el} className="map" aria-hidden />;
}
