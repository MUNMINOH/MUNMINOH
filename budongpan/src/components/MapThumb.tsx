// 매물 카드용 위치 썸네일: 지도 타일 몇 장을 이어 붙여 매물 위치를 가운데에 보여 줘요.
// leaflet 을 불러오지 않는 가벼운 버전이라 첫 화면·목록 어디에 써도 부담이 적어요.
import { useAuth } from "../auth";

const TILE = 256;

function tileUrl(key: string | null | undefined, z: number, x: number, y: number) {
  return key
    ? `https://api.vworld.kr/req/wmts/1.0.0/${key}/Base/${z}/${y}/${x}.png`
    : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

export function MapThumb({ lat, lng, zoom = 17, halfW = 200, halfH = 90, className = "" }: {
  lat: number; lng: number; zoom?: number; halfW?: number; halfH?: number; className?: string;
}) {
  const { config } = useAuth();
  const n = 2 ** zoom;
  const px = ((lng + 180) / 360) * n * TILE;
  const r = (lat * Math.PI) / 180;
  const py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n * TILE;
  const tiles: { x: number; y: number; left: number; top: number }[] = [];
  for (let x = Math.floor((px - halfW) / TILE); x <= Math.floor((px + halfW) / TILE); x++) {
    for (let y = Math.floor((py - halfH) / TILE); y <= Math.floor((py + halfH) / TILE); y++) {
      tiles.push({ x, y, left: x * TILE - px, top: y * TILE - py });
    }
  }
  return (
    <div className={`map-thumb ${className}`} aria-hidden="true">
      <div className="map-thumb-c">
        {tiles.map((t) => (
          <img key={`${t.x}-${t.y}`} src={tileUrl(config?.vworldKey, zoom, t.x, t.y)} alt="" loading="lazy" decoding="async"
            style={{ left: t.left, top: t.top }} />
        ))}
      </div>
      <span className="map-thumb-pin" />
    </div>
  );
}
