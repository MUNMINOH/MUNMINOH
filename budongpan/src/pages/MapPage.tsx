import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DEAL_TYPES, PROPERTY_TYPES, ZONINGS, pyeong } from "../../shared/constants";
import { api, qs, type ListingSummary, type Parcel } from "../api";
import { useAuth } from "../auth";
import { pinHtml } from "../components/mapbase";
import { type BaseMap, type Handle, type LatLng, SEOUL, createBaseMap } from "../components/basemap";
import { DealsNearby } from "../components/Deals";
import { fetchParcel, geocode } from "../vworld";
import { GUEST_PARCELS_PER_DAY, guestParcelsLeft, takeGuestParcel } from "../guest";
import { JoinPrompt } from "../components/JoinPrompt";
import { MapThumb } from "../components/MapThumb";
import { Icon } from "../components/ui";
import { Kicker, priceText } from "./Home";
import { FavHeart } from "../components/FavHeart";

const PY = 3.305785;

type Filters = {
  type: string[];
  deal: string[];
  stay: boolean;
  priceMin: string; // 억
  priceMax: string;
  areaMin: string; // 평
  areaMax: string;
  zoning: string[];
  approvalFrom: string;
};

function readFilters(sp: URLSearchParams): Filters {
  const list = (k: string) => (sp.get(k) || "").split(",").filter(Boolean);
  return {
    type: list("type"),
    deal: list("deal"),
    stay: sp.get("stay") === "1",
    priceMin: sp.get("pmin") || "",
    priceMax: sp.get("pmax") || "",
    areaMin: sp.get("amin") || "",
    areaMax: sp.get("amax") || "",
    zoning: list("zoning"),
    approvalFrom: sp.get("year") || "",
  };
}

function writeFilters(f: Filters): Record<string, string> {
  const o: Record<string, string> = {};
  if (f.type.length) o.type = f.type.join(",");
  if (f.deal.length) o.deal = f.deal.join(",");
  if (f.stay) o.stay = "1";
  if (f.priceMin) o.pmin = f.priceMin;
  if (f.priceMax) o.pmax = f.priceMax;
  if (f.areaMin) o.amin = f.areaMin;
  if (f.areaMax) o.amax = f.areaMax;
  if (f.zoning.length) o.zoning = f.zoning.join(",");
  if (f.approvalFrom) o.year = f.approvalFrom;
  return o;
}

const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export default function MapPage() {
  const { config, me } = useAuth();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => readFilters(sp), [sp]);
  const setFilters = (f: Filters) => setSp(writeFilters(f), { replace: true });

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<BaseMap | null>(null);
  const pinsRef = useRef<Handle[]>([]);
  const parcelLayerRef = useRef<Handle | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [bbox, setBbox] = useState<string>("");
  const [items, setItems] = useState<ListingSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<ListingSummary | null>(null);
  const openParcelRef = useRef<(lat: number, lng: number) => void>(() => {});
  const [parcel, setParcel] = useState<{ lat: number; lng: number; data: Parcel | null; error?: string; gated?: boolean } | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [sheet, setSheet] = useState<"collapsed" | "half" | "expanded">("collapsed");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[] | null>(null);

  // 지도 만들기 (설정을 받은 뒤 한 번)
  useEffect(() => {
    if (!mapEl.current || mapRef.current || !config) return;
    let dead = false;
    const saved = sessionStorage.getItem("bp_map_view");
    const view = saved ? (JSON.parse(saved) as { c: LatLng; z: number }) : { c: SEOUL, z: 15 };
    createBaseMap(mapEl.current, config, { center: view.c, zoom: view.z, cadastreToggle: true }).then((map) => {
      if (dead) return map.destroy();
      mapRef.current = map;
      const update = () => {
        const b = map.bounds();
        setBbox([b.s, b.w, b.n, b.e].map((x) => x.toFixed(5)).join(","));
        sessionStorage.setItem("bp_map_view", JSON.stringify({ c: map.center(), z: map.zoom() }));
      };
      map.onMoveEnd(update);
      // 지도는 한 번만 만들기 때문에, 로그인 상태가 바뀌어도 최신 openParcel 을 부르도록 ref 로
      map.onClick((lat, lng) => openParcelRef.current(lat, lng));
      update();
      setMapReady(true);
    });
    return () => {
      dead = true;
      mapRef.current?.destroy();
      mapRef.current = null;
      pinsRef.current = [];
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  // 필지 정보
  const openParcel = useCallback(async (lat: number, lng: number) => {
    setSelected(null);
    parcelLayerRef.current?.remove();
    // 비회원은 하루 3곳까지 (가입 유도)
    if (!me && !takeGuestParcel()) {
      setParcel({ lat, lng, data: null, gated: true });
      return;
    }
    setParcel({ lat, lng, data: null });
    try {
      const data = await fetchParcel(config, lat, lng);
      setParcel({ lat, lng, data });
      if (data.geometry && mapRef.current) {
        parcelLayerRef.current = mapRef.current.addGeoJSON(data.geometry, { color: "#ff5c1b", weight: 3, fillOpacity: 0.15 });
      }
    } catch (e) {
      setParcel({ lat, lng, data: null, error: (e as Error).message });
    }
  }, [config, me]);
  openParcelRef.current = openParcel;

  // 첫 화면 검색창에서 넘어온 주소 (?q=)
  useEffect(() => {
    const q0 = sp.get("q");
    if (!q0 || !config || !mapReady) return;
    setQ(q0);
    setSp(writeFilters(filters), { replace: true });
    geocode(config, q0)
      .then((r) => (r.length === 1 ? goTo(r[0].lat, r[0].lng) : setResults(r)))
      .catch(() => setResults([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, mapReady]);

  // 매물 불러오기 (지도를 옮기거나 필터를 바꿀 때)
  useEffect(() => {
    if (!bbox) return;
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api.get<{ items: ListingSummary[] }>(
          `/listings${qs({
            bbox,
            type: filters.type,
            deal: filters.deal,
            stay: filters.stay,
            priceMin: filters.priceMin ? Math.round(Number(filters.priceMin) * 10000) : "",
            priceMax: filters.priceMax ? Math.round(Number(filters.priceMax) * 10000) : "",
            areaMin: filters.areaMin ? Math.round(Number(filters.areaMin) * PY) : "",
            areaMax: filters.areaMax ? Math.round(Number(filters.areaMax) * PY) : "",
            zoning: filters.zoning,
            approvalFrom: filters.approvalFrom,
          })}`,
        );
        setItems(r.items);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [bbox, filters]);

  // 가격 핀
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pinsRef.current.forEach((h) => h.remove());
    pinsRef.current = items.map((l) => {
      const on = selected?.id === l.id;
      return map.addHtml([l.lat, l.lng], pinHtml(l, on), {
        z: on ? 10 : l.is_stay ? 2 : 1,
        title: l.title,
        onClick: () => {
          setParcel(null);
          parcelLayerRef.current?.remove();
          setSelected(l);
        },
      });
    });
  }, [items, selected, mapReady]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 2) return;
    try {
      setResults(await geocode(config, q.trim()));
    } catch {
      setResults([]);
    }
  };
  const goTo = (lat: number, lng: number) => {
    mapRef.current?.setView([lat, lng], 18);
    setResults(null);
    openParcel(lat, lng);
  };

  const activeCount =
    filters.type.length + filters.deal.length + filters.zoning.length +
    (filters.priceMin || filters.priceMax ? 1 : 0) + (filters.areaMin || filters.areaMax ? 1 : 0) + (filters.approvalFrom ? 1 : 0);

  return (
    <div className="map-page">
      <aside className={`map-side ${sheet}`}>
        <div className="map-side-head">
          <button className="mobile-toggle" aria-label="목록 펼치기" onClick={() => setSheet(sheet === "collapsed" ? "half" : sheet === "half" ? "expanded" : "collapsed")} />
          <div className="filter-row">
            <button className={`chip stay ${filters.stay ? "on" : ""}`} onClick={() => setFilters({ ...filters, stay: !filters.stay })}>
              <Icon name="flame" size={15} /> 숙박 HOT
            </button>
            {DEAL_TYPES.map((d) => (
              <button key={d.id} className={`chip ${filters.deal.includes(d.id) ? "on" : ""}`} onClick={() => setFilters({ ...filters, deal: toggle(filters.deal, d.id) })}>
                {d.label}
              </button>
            ))}
            <button className={`chip ${showFilters || activeCount ? "on" : ""}`} onClick={() => { setShowFilters(!showFilters); setSheet("expanded"); }}>
              <Icon name="filter" size={15} /> 필터{activeCount ? ` ${activeCount}` : ""}
            </button>
          </div>
          <div className="map-count">
            <span className="muted">{loading ? "찾는 중…" : <>이 지역 매물 <b style={{ color: "var(--ink)" }}>{items.length}</b>개</>}</span>
            {me?.broker || me?.owner ? <Link className="link small" to="/listings/new">+ 매물 등록</Link> : <Link className="link small" to="/sell">매물 내놓기</Link>}
          </div>
        </div>
        <div className="map-side-body">
          {showFilters && (
            <div className="filter-panel">
              <div className="stack" style={{ gap: 8 }}>
                <span className="lbl">매물 유형</span>
                <div className="chips">
                  {PROPERTY_TYPES.map((t) => (
                    <button key={t.id} className={`chip ${filters.type.includes(t.id) ? "on" : ""}`} onClick={() => setFilters({ ...filters, type: toggle(filters.type, t.id) })}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                <span className="lbl">가격 (매매가·보증금, 억)</span>
                <div className="range">
                  <input className="input" inputMode="decimal" placeholder="최소" value={filters.priceMin} onChange={(e) => setFilters({ ...filters, priceMin: e.target.value.replace(/[^\d.]/g, "") })} />
                  <span className="muted">~</span>
                  <input className="input" inputMode="decimal" placeholder="최대" value={filters.priceMax} onChange={(e) => setFilters({ ...filters, priceMax: e.target.value.replace(/[^\d.]/g, "") })} />
                </div>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                <span className="lbl">면적 (평 · 연면적, 없으면 대지면적)</span>
                <div className="range">
                  <input className="input" inputMode="decimal" placeholder="최소" value={filters.areaMin} onChange={(e) => setFilters({ ...filters, areaMin: e.target.value.replace(/[^\d.]/g, "") })} />
                  <span className="muted">~</span>
                  <input className="input" inputMode="decimal" placeholder="최대" value={filters.areaMax} onChange={(e) => setFilters({ ...filters, areaMax: e.target.value.replace(/[^\d.]/g, "") })} />
                </div>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>용도지역</span>
                  <select className="select" value={filters.zoning[0] || ""} onChange={(e) => setFilters({ ...filters, zoning: e.target.value ? [e.target.value] : [] })}>
                    <option value="">전체</option>
                    {ZONINGS.map((z) => <option key={z}>{z}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>사용승인</span>
                  <select className="select" value={filters.approvalFrom} onChange={(e) => setFilters({ ...filters, approvalFrom: e.target.value })}>
                    <option value="">전체</option>
                    {[2020, 2015, 2010, 2000, 1990].map((y) => <option key={y} value={y}>{y}년 이후</option>)}
                  </select>
                </label>
              </div>
              <div className="row">
                <button className="btn" onClick={() => setFilters(readFilters(new URLSearchParams()))}>초기화</button>
                <button className="btn primary grow" onClick={() => setShowFilters(false)}>매물 {items.length}개 보기</button>
              </div>
            </div>
          )}
          {filters.stay && (
            <div className="notice" style={{ margin: "12px 16px" }}>
              올린 사람이 숙박 매물로 표시한 것만 보여요. 숙박업 영업이 가능한지는 부동판이 판단하지 않으니, 용도지역·건축물 용도·인허가를 꼭 따로 확인하세요.
            </div>
          )}
          {items.length === 0 && !loading && (
            <div className="empty small">이 지역에는 조건에 맞는 매물이 없어요.<br />지도를 옮기거나 필터를 바꿔 보세요.</div>
          )}
          {items.map((l) => (
            <div
              key={l.id}
              className={`listing-card ${selected?.id === l.id ? "on" : ""}`}
              onClick={() => {
                setSelected(l);
                setParcel(null);
                mapRef.current?.panTo([l.lat, l.lng]);
              }}
            >
              <MapThumb lat={l.lat} lng={l.lng} halfW={42} halfH={42} />
              <FavHeart id={l.id} className="in-row" />
              <Kicker l={l} />
              <div className="price">{priceText(l)}</div>
              <div className="t">{l.title}</div>
              <div className="li-meta">
                <span>{l.address}</span>
                {l.land_area ? <span>대지 {pyeong(l.land_area)}</span> : null}
                {l.floor_area ? <span>연면적 {pyeong(l.floor_area)}</span> : null}
              </div>
              {l.broker_office && <div className="tiny" style={{ marginTop: 6, color: "var(--faint)" }}>{l.broker_office}</div>}
            </div>
          ))}
        </div>
      </aside>

      <div className="map-wrap">
        <div ref={mapEl} className="map" role="application" aria-label="매물 지도" />
        <form className="map-search" onSubmit={search}>
          <div className="bar">
            <Icon name="search" size={19} />
            <input placeholder="지번·도로명 주소 검색 (예: 역삼동 737)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="주소 검색" />
            {results && <button type="button" className="x" aria-label="검색 결과 닫기" onClick={() => setResults(null)}>×</button>}
          </div>
          {results && (
            <div className="map-search-results">
              {results.length ? results.map((r, i) => (
                <button type="button" key={i} onClick={() => goTo(r.lat, r.lng)}>{r.label}</button>
              )) : <div className="small muted" style={{ padding: 12 }}>{config?.vworldKey ? "검색 결과가 없어요" : "주소 검색은 브이월드 키를 연결하면 쓸 수 있어요"}</div>}
            </div>
          )}
        </form>
        {!parcel && !selected && <div className="map-hint">지도에서 필지를 누르면 토지·건물 정보를 보여 줘요</div>}

        {selected && (
          <div className="panel">
            <div className="panel-head">
              <div>
                <Kicker l={selected} />
                <h3>{selected.title}</h3>
              </div>
              <div className="panel-acts">
                <FavHeart id={selected.id} className="flat" />
                <button className="x" aria-label="닫기" onClick={() => setSelected(null)}>×</button>
              </div>
            </div>
            <div className="panel-body">
              <div>
                <div className="big-price">{priceText(selected)}</div>
                <div className="small muted" style={{ marginTop: 2 }}>{selected.address}</div>
              </div>
              <dl className="facts">
                <div className="fact"><dt>대지면적</dt><dd>{selected.land_area ? pyeong(selected.land_area) : "-"}{selected.land_area ? <small>{selected.land_area.toLocaleString()}㎡</small> : null}</dd></div>
                <div className="fact"><dt>연면적</dt><dd>{selected.floor_area ? pyeong(selected.floor_area) : "-"}{selected.floor_area ? <small>{selected.floor_area.toLocaleString()}㎡</small> : null}</dd></div>
                {selected.zoning ? <div className="fact" style={{ gridColumn: "1 / -1" }}><dt>용도지역</dt><dd>{selected.zoning}</dd></div> : null}
              </dl>
              <Link className="btn brand lg block" to={`/listings/${selected.id}`}>자세히 보기 · 문의</Link>
            </div>
          </div>
        )}

        {parcel && (
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="kicker">필지 정보</div>
                <h3>{parcel.gated ? "오늘 무료로 볼 수 있는 필지를 다 봤어요" : parcel.data?.address || (parcel.data ? "" : "불러오는 중…")}</h3>
              </div>
              <button className="x" aria-label="닫기" onClick={() => { setParcel(null); parcelLayerRef.current?.remove(); }}>×</button>
            </div>
            <div className="panel-body">
              {parcel.gated && (
                <JoinPrompt
                  title={`비회원은 하루 ${GUEST_PARCELS_PER_DAY}곳까지 볼 수 있어요`}
                  desc="가입하면 필지 정보·건축물대장·주변 실거래가를 제한 없이 볼 수 있어요. 관심 매물도 모아 볼 수 있어요."
                  next="/map"
                />
              )}
              {!me && !parcel.gated && parcel.data?.pnu && (
                <div className="tiny muted">비회원 무료 조회 오늘 {guestParcelsLeft()}번 남았어요 · <Link className="link" to="/signup?next=%2Fmap">가입하면 무제한</Link></div>
              )}
              {parcel.error && <div className="error">{parcel.error}</div>}
              {parcel.data && !parcel.data.configured && !parcel.data.demo && (
                <div className="info">필지 정보는 브이월드·공공데이터포털 키를 연결하면 보여요.</div>
              )}
              {parcel.data?.notFound && <div className="info">이 위치에서 필지를 찾지 못했어요.</div>}
              {parcel.data?.demo && <div className="notice">개발용 예시 값이에요. 실제 정보가 아니에요.</div>}
              {parcel.data?.pnu && (
                <>
                  <dl className="facts">
                    <div className="fact" style={{ gridColumn: "1 / -1" }}><dt>용도지역</dt><dd>{parcel.data.zoning || "-"}{parcel.data.zoning2 ? <small>{parcel.data.zoning2}</small> : null}</dd></div>
                    <div className="fact"><dt>토지면적</dt><dd>{parcel.data.area ? `${parcel.data.areaApprox ? "약 " : ""}${pyeong(parcel.data.area)}` : "-"}{parcel.data.area ? <small>{parcel.data.area.toLocaleString()}㎡</small> : null}</dd></div>
                    <div className="fact"><dt>공시지가 (㎡당)</dt><dd>{parcel.data.officialPrice ? `${parcel.data.officialPrice.toLocaleString()}원` : "-"}{parcel.data.officialYear ? <small>{parcel.data.officialYear}년 기준</small> : null}</dd></div>
                    <div className="fact"><dt>지목</dt><dd>{parcel.data.jimok || "-"}</dd></div>
                    <div className="fact"><dt>접한 도로</dt><dd>{parcel.data.road || "-"}</dd></div>
                    <div className="fact" style={{ gridColumn: "1 / -1" }}><dt>이용상황</dt><dd>{parcel.data.landUse || "-"}</dd></div>
                  </dl>
                  {parcel.data.buildings && parcel.data.buildings.length > 0 ? (
                    <div className="stack" style={{ gap: 8 }}>
                      <span className="bold">건축물대장</span>
                      {parcel.data.buildings.slice(0, 5).map((b, i) => (
                        <div key={i} className="bldg">
                          <div><b>{b.name || "건물"}</b> <span className="muted">{b.use}</span></div>
                          <div className="muted">
                            사용승인 {b.approved || "-"} · 지상 {b.floorsAbove ?? "-"}층 / 지하 {b.floorsBelow ?? "-"}층
                            {b.totalArea ? ` · 연면적 ${pyeong(b.totalArea)}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="small muted">{parcel.data.errors?.length ? "건축물대장을 불러오지 못했거나 등록된 건물이 없어요." : "건축물대장에 등록된 건물이 없어요."}</div>
                  )}
                  <div className="tiny muted">출처: 국토교통부 브이월드(토지특성), 건축HUB(건축물대장). 공적 장부와 다를 수 있으니 거래 전 원본을 확인하세요.</div>
                  {parcel.data.dong && <><div className="divider" style={{ margin: "4px 0" }} /><DealsNearby pnu={parcel.data.pnu} dong={parcel.data.dong} limit={me ? undefined : 3} /></>}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
