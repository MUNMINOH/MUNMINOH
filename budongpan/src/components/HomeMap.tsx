// 첫 화면 오른쪽의 실제 지도: 지금 올라온 매물 가격 핀을 그대로 보여 줍니다 (꾸민 그림이 아니라 진짜 화면)
import { useEffect, useRef } from "react";
import type { ListingSummary } from "../api";
import { useAuth } from "../auth";
import { type BaseMap, type LatLng, SEOUL, createBaseMap } from "./basemap";
import { pinHtml } from "./mapbase";

export default function HomeMap({ listings }: { listings: ListingSummary[] }) {
  const { config } = useAuth();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || !config) return;
    const node = el.current;
    let map: BaseMap | null = null;
    let dead = false;
    // 이 지도를 눌러 지도 화면으로 가면 같은 자리에서 시작
    const box = node.parentElement;
    const save = () => {
      if (!map) return;
      sessionStorage.setItem("bp_map_view", JSON.stringify({ c: map.center(), z: Math.max(map.zoom(), 14) }));
    };
    box?.addEventListener("click", save, true);
    createBaseMap(node, config, { center: SEOUL, zoom: 14, interactive: false }).then((m) => {
      if (dead) return m.destroy();
      map = m;
      const pts = listings.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng));
      for (const l of pts) m.addHtml([l.lat, l.lng], pinHtml(l));
      // 매물이 가장 몰린 동네만 보여 줌 (전국을 다 담으면 핀이 겹쳐 안 읽혀요)
      if (pts.length) {
        const med = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
        const cLat = med(pts.map((l) => l.lat)), cLng = med(pts.map((l) => l.lng));
        const near = pts.filter((l) => Math.abs(l.lat - cLat) < 0.03 && Math.abs(l.lng - cLng) < 0.04);
        m.fit((near.length ? near : pts).map((l) => [l.lat, l.lng] as LatLng), { padding: 60, maxZoom: 15 });
      }
    });
    return () => {
      dead = true;
      box?.removeEventListener("click", save, true);
      map?.destroy();
    };
  }, [config, listings]);
  return <div ref={el} className="map" aria-hidden />;
}
