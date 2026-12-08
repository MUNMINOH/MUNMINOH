import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DEAL_TYPES, PROMO, PROPERTY_TYPES, ZONINGS, promoPhase } from "../../shared/constants";
import { api, qs, type Listing, type Parcel } from "../api";
import { useAuth } from "../auth";
import { type BaseMap, type Handle, type LatLng, SEOUL, createBaseMap } from "../components/basemap";
import { ErrorBox, Gate, Loading, useToast } from "../components/ui";
import { fetchParcel, geocode } from "../vworld";

type F = Record<string, string | boolean>;

const EMPTY: F = {
  title: "", property_type: "building", deal_type: "sale", price: "", monthly_rent: "", land_area: "", floor_area: "",
  floors_above: "", floors_below: "", approval_date: "", zoning: "", road: "", address: "", lat: "", lng: "", pnu: "",
  is_stay: false, description: "",
};

const DOT = { color: "#ff5c1b", weight: 3, fillOpacity: 0.3 };

function LocationPicker({ f, setF }: { f: F; setF: (fn: (f: F) => F) => void }) {
  const { config } = useAuth();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<BaseMap | null>(null);
  const markerRef = useRef<Handle | null>(null);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");

  const place = async (lat: number, lng: number) => {
    markerRef.current?.remove();
    markerRef.current = mapRef.current?.addCircle([lat, lng], 10, DOT) ?? null;
    setF((f) => ({ ...f, lat: lat.toFixed(7), lng: lng.toFixed(7) }));
    setMsg("필지 정보를 불러오는 중…");
    try {
      const p = await fetchParcel(config, lat, lng);
      if (p.pnu) {
        const b = p.buildings?.[0];
        setF((f) => ({
          ...f,
          pnu: p.demo ? "" : p.pnu!,
          address: f.address || (p.demo ? "" : p.address || ""),
          zoning: f.zoning || ((ZONINGS as readonly string[]).includes(p.zoning || "") ? p.zoning! : ""),
          road: f.road || p.road || "",
          land_area: f.land_area || (p.area && !p.areaApprox ? String(p.area) : ""),
          floor_area: f.floor_area || (b?.totalArea ? String(b.totalArea) : ""),
          floors_above: f.floors_above || (b?.floorsAbove != null ? String(b.floorsAbove) : ""),
          floors_below: f.floors_below || (b?.floorsBelow != null ? String(b.floorsBelow) : ""),
          approval_date: f.approval_date || b?.approved || "",
        }));
        setMsg(p.demo ? "위치를 정했어요. (키가 없어 예시 값으로 빈칸을 채웠어요)" : "공적 자료로 빈칸을 채웠어요. 실제와 다르면 고쳐 주세요.");
      } else setMsg("위치를 정했어요.");
    } catch {
      setMsg("위치를 정했어요.");
    }
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useEffect(() => {
    if (!el.current || mapRef.current || !config) return;
    let dead = false;
    const start: LatLng = f.lat ? [Number(f.lat), Number(f.lng)] : SEOUL;
    createBaseMap(el.current, config, { center: start, zoom: f.lat ? 17 : 14, cadastreToggle: true }).then((map) => {
      if (dead) return map.destroy();
      mapRef.current = map;
      if (f.lat) markerRef.current = map.addCircle(start, 10, DOT);
      map.onClick((lat, lng) => placeRef.current(lat, lng));
    });
    return () => {
      dead = true;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const search = async () => {
    const items = await geocode(config, q.trim()).catch(() => []);
    if (items[0]) {
      mapRef.current?.setView([items[0].lat, items[0].lng], 18);
      setF((f) => ({ ...f, address: f.address || items[0].label }));
      place(items[0].lat, items[0].lng);
    } else setMsg("주소를 찾지 못했어요. 지도에서 직접 눌러 주세요.");
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row">
        <input className="input" placeholder="주소로 찾기 (예: 역삼동 737)" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} />
        <button type="button" className="btn" onClick={search}>찾기</button>
      </div>
      <div ref={el} className="mini-map" style={{ height: 300 }} />
      <span className="small muted">{msg || "지도에서 매물 위치를 눌러 주세요. 누른 필지의 공적 자료로 빈칸을 채워 드려요."}</span>
    </div>
  );
}

function FormBody() {
  const { me, refresh } = useAuth();
  const asOwner = !me?.broker && !!me?.owner;
  const toast = useToast();
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setFState] = useState<F>(EMPTY);
  const [loaded, setLoaded] = useState(!id);
  const [confirm, setConfirm] = useState(!!id);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const setF = (fn: (f: F) => F) => setFState(fn);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setFState((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  useEffect(() => {
    if (!id) return;
    api.get<{ item: Listing }>(`/listings/${id}`).then(({ item }) => {
      const o: F = { ...EMPTY };
      for (const k of Object.keys(EMPTY)) {
        const v = (item as unknown as Record<string, unknown>)[k];
        o[k] = k === "is_stay" ? !!v : v == null ? "" : String(v);
      }
      setFState(o);
      setLoaded(true);
    });
  }, [id]);

  if (!loaded) return <Loading />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!f.lat) return setErr(new Error("지도에서 매물 위치를 눌러 주세요"));
    setBusy(true);
    try {
      const payload = { ...f, confirmTruth: confirm };
      if (id) {
        const r = await api.put<{ review?: boolean }>(`/listings/${id}`, payload);
        if (r.review) toast("고친 내용은 운영자가 확인한 뒤 공개돼요");
        nav(`/listings/${id}`);
      } else {
        const r = await api.post<{ id: number; review?: boolean; earlyBird?: boolean }>("/listings", payload);
        if (r.review) toast(promoPhase() === "on" && !me?.earlyBird ? "올렸어요. 운영자가 확인해 공개 승인되면 얼리버드가 확정돼요" : "올렸어요. 운영자가 확인한 뒤 공개돼요");
        if (r.earlyBird) {
          toast(`얼리버드가 확정됐어요. 유료로 바뀐 뒤 ${PROMO.earlyBirdFreeMonths}개월 100% 할인이에요`);
          refresh();
        }
        nav(`/listings/${r.id}`);
      }
    } catch (e) {
      setErr(e);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack lg" onSubmit={submit}>
      <div className="page-head">
        <div>
          <h1>{id ? "매물 수정" : "매물 등록"}</h1>
          <p className="muted">{asOwner
            ? `건물주 직접 매물이에요. ${promoPhase() === "after" ? "" : "오픈 이벤트 기간이라 등록은 무료예요. "}운영자가 인증한 부동산과 같은지 확인한 뒤 공개돼요 (보통 하루 안).`
            : `${promoPhase() === "after" ? "" : "오픈 이벤트 기간이라 등록은 무료예요. "}공인중개사법에 따른 표시·광고 명시사항(소재지·면적·가격·종류·거래 형태·층수·사용승인일)을 채워 주세요.`}</p>
          {asOwner && me?.owner?.property && <p className="small" style={{ marginTop: 6 }}>인증한 부동산: <b>{me.owner.property}</b></p>}
        </div>
      </div>
      <ErrorBox error={err} />
      <section className="card stack">
        <h2>위치</h2>
        <LocationPicker f={f} setF={setF} />
        <label className="field"><span>소재지 (광고에 보이는 주소)</span><input className="input" required maxLength={120} value={String(f.address)} onChange={set("address")} placeholder="서울 강남구 역삼동 000-0" /></label>
      </section>
      <section className="card stack">
        <h2>기본 정보</h2>
        <div className="form-grid">
          <label className="field full"><span>제목</span><input className="input" required maxLength={60} value={String(f.title)} onChange={set("title")} placeholder="역삼역 도보 5분 코너 근생 빌딩" /></label>
          <label className="field"><span>매물 유형</span>
            <select className="select" value={String(f.property_type)} onChange={set("property_type")}>{PROPERTY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </label>
          <label className="field"><span>거래 유형</span>
            <select className="select" value={String(f.deal_type)} onChange={set("deal_type")}>{DEAL_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </label>
          <label className="field"><span>{f.deal_type === "sale" ? "매매가" : "보증금"} <span className="hint">만원</span></span><input className="input" required inputMode="numeric" value={String(f.price)} onChange={set("price")} placeholder="예: 450000 (45억)" /></label>
          {f.deal_type === "monthly" && <label className="field"><span>월세 <span className="hint">만원</span></span><input className="input" required inputMode="numeric" value={String(f.monthly_rent)} onChange={set("monthly_rent")} /></label>}
          <label className="check full">
            <input type="checkbox" checked={!!f.is_stay} onChange={set("is_stay")} />
            <span><b>숙박 매물</b>로도 보여 주기 <span className="muted small">(호스텔·게스트하우스 등. 지도의 '숙박 HOT'과 첫 화면 숙박 매물 모음에 함께 보여요. 숙박업 영업이 가능한지는 부동판이 판단하지 않아요)</span></span>
          </label>
        </div>
      </section>
      <section className="card stack">
        <h2>토지·건물</h2>
        <div className="form-grid">
          <label className="field"><span>대지면적 <span className="hint">㎡</span></span><input className="input" inputMode="decimal" value={String(f.land_area)} onChange={set("land_area")} /></label>
          <label className="field"><span>연면적 <span className="hint">㎡</span></span><input className="input" inputMode="decimal" value={String(f.floor_area)} onChange={set("floor_area")} /></label>
          <label className="field"><span>지상 층수</span><input className="input" inputMode="numeric" value={String(f.floors_above)} onChange={set("floors_above")} /></label>
          <label className="field"><span>지하 층수</span><input className="input" inputMode="numeric" value={String(f.floors_below)} onChange={set("floors_below")} /></label>
          <label className="field"><span>사용승인일</span><input className="input" placeholder="2005-03-21" value={String(f.approval_date)} onChange={set("approval_date")} /></label>
          <label className="field"><span>용도지역</span>
            <select className="select" value={String(f.zoning)} onChange={set("zoning")}><option value="">선택</option>{ZONINGS.map((z) => <option key={z}>{z}</option>)}</select>
          </label>
          <label className="field"><span>접한 도로</span><input className="input" maxLength={40} value={String(f.road)} onChange={set("road")} placeholder="예: 광대로한면, 중로각지" /></label>
          <label className="field full"><span>설명</span><textarea className="textarea" maxLength={4000} value={String(f.description)} onChange={set("description")} placeholder="임대 현황, 수익률, 특이사항 등" /></label>
        </div>
      </section>
      {!id && (
        <label className="check card">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          {asOwner
            ? <span>제 소유(등기부상 소유자) 부동산이고, 가격·면적 등 내용이 사실과 같아요. 다른 사람의 매물을 대신 올리거나 중개하지 않아요. 거래가 끝나면 바로 거래 완료로 바꿀게요.</span>
            : <span>실제로 중개 의뢰를 받은 매물이고, 가격·면적 등 표시 내용이 사실과 같아요. 거래가 끝나면 바로 거래 완료로 바꿀게요. (허위·과장 광고는 공인중개사법 위반이에요)</span>}
        </label>
      )}
      <button className="btn brand lg" disabled={busy || !confirm}>{id ? "저장" : "매물 올리기"}</button>
    </form>
  );
}

export default function ListingForm() {
  return (
    <main className="page mid">
      <Gate need="seller"><FormBody /></Gate>
    </main>
  );
}
