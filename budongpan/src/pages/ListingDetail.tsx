import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DEAL_TYPES, PROPERTY_TYPES, labelOf, pyeong } from "../../shared/constants";
import { api, type Listing } from "../api";
import { useAuth } from "../auth";
import { createMap } from "../components/mapbase";
import { ErrorBox, Icon, Loading, ReportButton, timeAgo, useAsync, useToast } from "../components/ui";
import { priceText } from "./Home";

function MiniMap({ lat, lng }: { lat: number; lng: number }) {
  const { config } = useAuth();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || !config) return;
    const map = createMap(el.current, config, { scrollWheelZoom: false, dragging: !L.Browser.mobile }).setView([lat, lng], 17);
    L.circleMarker([lat, lng], { radius: 10, color: "#ff6b2c", weight: 3, fillOpacity: 0.3 }).addTo(map);
    return () => {
      map.remove();
    };
  }, [lat, lng, config]);
  return <div ref={el} className="mini-map" />;
}

function InquiryForm({ id }: { id: number }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", phone: "", message: "이 매물 아직 거래 가능한가요? 자료 받아 볼 수 있을까요?", agreePrivacy: false });
  const [err, setErr] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done) return <div className="ok">문의를 중개사님께 보냈어요. 남겨 주신 연락처로 연락이 갈 거예요.</div>;
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api.post(`/listings/${id}/inquiries`, f);
          setDone(true);
          toast("문의를 보냈어요");
        } catch (e) {
          setErr(e);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-grid">
        <label className="field"><span>이름</span><input className="input" required maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>연락처</span><input className="input" required inputMode="tel" placeholder="010-1234-5678" maxLength={20} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="field full"><span>문의 내용</span><textarea className="textarea" style={{ minHeight: 90 }} required maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      </div>
      <label className="check small">
        <input type="checkbox" checked={f.agreePrivacy} onChange={(e) => setF({ ...f, agreePrivacy: e.target.checked })} />
        <span>이름·연락처·문의 내용을 이 매물을 올린 중개사에게 전달하는 데 동의해요. (문의 응대 목적, 문의 후 1년 보관)</span>
      </label>
      <ErrorBox error={err} />
      <button className="btn brand lg" disabled={busy || !f.agreePrivacy}>중개사에게 문의 보내기</button>
    </form>
  );
}

export default function ListingDetail() {
  const { id } = useParams();
  const { data, loading, error, reload } = useAsync(() => api.get<{ item: Listing; mine: boolean }>(`/listings/${id}`), [id]);
  const toast = useToast();
  if (loading) return <Loading />;
  if (error || !data) return <main className="page narrow"><ErrorBox error={error} /></main>;
  const l = data.item;
  const call = () => {
    api.post(`/listings/${l.id}/call`).catch(() => {});
  };
  const setStatus = async (status: string) => {
    await api.post(`/listings/${l.id}/status`, { status });
    toast(status === "closed" ? "거래 완료로 바꿨어요" : "다시 공개했어요");
    reload();
  };
  return (
    <main className="page mid">
      <div className="stack lg">
        <div className="stack" style={{ gap: 8 }}>
          <div className="row wrap">
            <span className="badge">{labelOf(PROPERTY_TYPES, l.property_type)}</span>
            <span className="badge blue">{labelOf(DEAL_TYPES, l.deal_type)}</span>
            {!!l.is_stay && <span className="badge brand">호스텔·숙박</span>}
            {l.status === "closed" && <span className="badge">거래 완료</span>}
            {l.status === "hidden" && <span className="badge red">신고 확인 후 비공개</span>}
          </div>
          <h1>{l.title}</h1>
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em" }}>{priceText(l)}</div>
          <div className="muted small">{l.address} · 등록 {timeAgo(l.created_at!)}</div>
        </div>

        {data.mine && (
          <div className="card pad-sm row wrap between">
            <span className="small">조회 <b>{l.views ?? 0}</b> · 전화 버튼 <b>{l.call_clicks ?? 0}</b></span>
            <div className="row">
              <Link className="btn sm" to={`/listings/${l.id}/edit`}>수정</Link>
              {l.status === "active" && <button className="btn sm" onClick={() => setStatus("closed")}>거래 완료</button>}
              {l.status === "closed" && <button className="btn sm" onClick={() => setStatus("active")}>다시 공개</button>}
            </div>
          </div>
        )}

        <div className="grid c2" style={{ alignItems: "start" }}>
          <div className="stack">
            <section className="card stack">
              <h2>매물 정보</h2>
              <dl className="kv">
                <dt>소재지</dt><dd>{l.address}</dd>
                <dt>종류</dt><dd>{labelOf(PROPERTY_TYPES, l.property_type)}</dd>
                <dt>거래 형태</dt><dd>{labelOf(DEAL_TYPES, l.deal_type)}</dd>
                <dt>가격</dt><dd>{priceText(l)}</dd>
                <dt>대지면적</dt><dd>{l.land_area ? `${l.land_area.toLocaleString()}㎡ (${pyeong(l.land_area)})` : "-"}</dd>
                <dt>연면적</dt><dd>{l.floor_area ? `${l.floor_area.toLocaleString()}㎡ (${pyeong(l.floor_area)})` : "-"}</dd>
                <dt>층수</dt><dd>{l.floors_above != null ? `지상 ${l.floors_above}층` : "-"}{l.floors_below ? ` / 지하 ${l.floors_below}층` : ""}</dd>
                <dt>사용승인일</dt><dd>{l.approval_date || "-"}</dd>
                <dt>용도지역</dt><dd>{l.zoning || "-"}</dd>
                <dt>접한 도로</dt><dd>{l.road || "-"}</dd>
              </dl>
            </section>
            {l.description && (
              <section className="card stack">
                <h2>설명</h2>
                <p className="pre">{l.description}</p>
              </section>
            )}
            <MiniMap lat={l.lat} lng={l.lng} />
            {!!l.is_stay && (
              <div className="notice">숙박업 영업이 가능한지는 부동판이 판단하지 않아요. 용도지역·건축물 용도·인허가는 관할 관청과 중개사에게 꼭 확인하세요.</div>
            )}
          </div>

          <div className="stack">
            <section className="card stack">
              <h2>중개사무소</h2>
              <dl className="kv">
                <dt>사무소</dt><dd>{l.broker_office}</dd>
                <dt>대표</dt><dd>{l.broker_name}</dd>
                <dt>등록번호</dt><dd>{l.broker_reg_no}</dd>
                <dt>소재지</dt><dd>{l.broker_address}</dd>
                <dt>전화</dt><dd>{l.broker_phone}</dd>
              </dl>
              <a className="btn primary lg" href={`tel:${l.broker_phone}`} onClick={call}><Icon name="phone" size={18} /> 전화하기</a>
              <p className="tiny muted">이 매물은 위 개업공인중개사가 직접 등록했어요. 부동판은 거래를 중개하지 않아요.</p>
            </section>
            {l.status === "active" && !data.mine && (
              <section className="card stack">
                <h2>문의 남기기</h2>
                <InquiryForm id={l.id} />
              </section>
            )}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <ReportButton type="listing" id={l.id} label="허위매물 신고" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
