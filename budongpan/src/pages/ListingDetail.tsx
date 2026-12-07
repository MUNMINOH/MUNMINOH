import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { pyeong } from "../../shared/constants";
import { api, type Listing } from "../api";
import { useAuth } from "../auth";
import { type BaseMap, createBaseMap } from "../components/basemap";
import { ErrorBox, Icon, Loading, ReportButton, timeAgo, useAsync, useToast } from "../components/ui";
import { Kicker, priceText } from "./Home";
import { AreaTalk } from "../components/AreaTalk";

function MiniMap({ lat, lng }: { lat: number; lng: number }) {
  const { config } = useAuth();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || !config) return;
    let map: BaseMap | null = null;
    let dead = false;
    const touch = window.matchMedia("(pointer: coarse)").matches; // 휴대폰에선 화면 스크롤이 지도에 걸리지 않게
    createBaseMap(el.current, config, { center: [lat, lng], zoom: 17, scrollZoom: false, dragging: !touch }).then((m) => {
      if (dead) return m.destroy();
      map = m;
      m.addCircle([lat, lng], 11, { color: "#ff5c1b", weight: 3, fillOpacity: 0.25 });
    });
    return () => {
      dead = true;
      map?.destroy();
    };
  }, [lat, lng, config]);
  return <div ref={el} className="mini-map" />;
}

function InquiryForm({ id, owner }: { id: number; owner?: boolean }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", phone: "", message: "이 매물 아직 거래 가능한가요? 자료 받아 볼 수 있을까요?", agreePrivacy: false });
  const [err, setErr] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done) return <div className="ok">{owner ? "문의를 소유자에게 보냈어요" : "문의를 중개사님께 보냈어요"}. 남겨 주신 연락처로 연락이 갈 거예요.</div>;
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
      <div className="stack">
        <label className="field"><span>이름</span><input className="input" required maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>연락처</span><input className="input" required inputMode="tel" placeholder="010-1234-5678" maxLength={20} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="field"><span>문의 내용</span><textarea className="textarea" style={{ minHeight: 90 }} required maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      </div>
      <label className="check small">
        <input type="checkbox" checked={f.agreePrivacy} onChange={(e) => setF({ ...f, agreePrivacy: e.target.checked })} />
        <span>이름·연락처·문의 내용을 이 매물을 올린 {owner ? "소유자" : "중개사"}에게 전달하는 데 동의해요. (문의 응대 목적, 문의 후 1년 보관)</span>
      </label>
      <ErrorBox error={err} />
      <button className="btn brand lg block" disabled={busy || !f.agreePrivacy}>{owner ? "소유자에게 문의 보내기" : "중개사에게 문의 보내기"}</button>
    </form>
  );
}

// 관심 매물 하트. 비회원은 로그인 화면으로
function FavButton({ id, initial }: { id: number; initial: boolean }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`btn sm fav${on ? " on" : ""}`}
      aria-pressed={on}
      disabled={busy}
      onClick={async () => {
        if (!me) {
          toast("로그인하면 관심 매물로 모아 볼 수 있어요");
          nav(`/login?next=${encodeURIComponent(`/listings/${id}`)}`);
          return;
        }
        setBusy(true);
        try {
          const r = await api.post<{ favorited: boolean }>(`/listings/${id}/favorite`);
          setOn(r.favorited);
          toast(r.favorited ? "관심 매물에 담았어요 (내 정보 → 관심 매물)" : "관심 매물에서 뺐어요");
        } catch (e) {
          toast(e instanceof Error ? e.message : "문제가 생겼어요");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="heart" size={16} /> {on ? "관심 매물" : "관심"}
    </button>
  );
}

export default function ListingDetail() {
  const { id } = useParams();
  const { data, loading, error, reload } = useAsync(() => api.get<{ item: Listing; mine: boolean; favorited?: boolean }>(`/listings/${id}`), [id]);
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
  const owner = l.seller_kind === "owner";
  const facts: [string, string, string?][] = [
    ["대지면적", l.land_area ? pyeong(l.land_area) : "-", l.land_area ? `${l.land_area.toLocaleString()}㎡` : undefined],
    ["연면적", l.floor_area ? pyeong(l.floor_area) : "-", l.floor_area ? `${l.floor_area.toLocaleString()}㎡` : undefined],
    ["층수", l.floors_above != null ? `지상 ${l.floors_above}층` : "-", l.floors_below ? `지하 ${l.floors_below}층` : undefined],
    ["사용승인", l.approval_date || "-"],
    ["용도지역", l.zoning || "-"],
    ["접한 도로", l.road || "-"],
  ];
  return (
    <main className="page">
      <div className="ld">
        <div className="ld-main">
          <section className="card ld-top">
            <div className="row wrap between">
              <Kicker l={l} />
              <div className="row">
                {l.status === "closed" && <span className="badge">거래 완료</span>}
                {l.status === "hidden" && <span className="badge red">신고 확인 후 비공개</span>}
                {l.status === "review" && <span className="badge blue">검수 중</span>}
                {l.status === "rejected" && <span className="badge red">반려</span>}
                {!data.mine && (l.status === "active" || l.status === "closed") && <FavButton key={l.id} id={l.id} initial={!!data.favorited} />}
              </div>
            </div>
            <div className="price">{priceText(l)}</div>
            <h1>{l.title}</h1>
            <div className="addr">{l.address} · 등록 {timeAgo(l.created_at!)}</div>
          </section>

          {data.mine && l.status === "review" && (
            <div className="info">운영자가 인증한 부동산과 같은 매물인지 확인하고 있어요. 확인이 끝나면 지도에 공개돼요 (보통 하루 안).</div>
          )}
          {data.mine && l.status === "rejected" && (
            <div className="error">공개되지 않았어요{l.review_note ? `: ${l.review_note}` : ""}. 내용을 고쳐 저장하면 다시 확인해요.</div>
          )}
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

          <section className="card stack">
            <h2>매물 정보</h2>
            <dl className="facts c3">
              {facts.map(([k, v, sub]) => (
                <div key={k} className="fact"><dt>{k}</dt><dd>{v}{sub && <small>{sub}</small>}</dd></div>
              ))}
            </dl>
            {l.description && <p className="pre" style={{ fontSize: 15.5, lineHeight: 1.75, color: "var(--ink-2)", marginTop: 8 }}>{l.description}</p>}
          </section>

          <section className="card stack">
            <h2>위치</h2>
            <MiniMap lat={l.lat} lng={l.lng} />
            <div className="small muted">{l.address}</div>
            {!!l.is_stay && (
              <div className="notice">숙박업 영업이 가능한지는 부동판이 판단하지 않아요. 용도지역·건축물 용도·인허가는 관할 관청과 중개사에게 꼭 확인하세요.</div>
            )}
          </section>

          <AreaTalk address={l.address} />
        </div>

        <aside className="ld-side">
          {owner ? (
            <section className="card stack contact">
              <div>
                <div className="kicker">판매자</div>
                <div className="office" style={{ marginTop: 4 }}>소유자 직접</div>
              </div>
              <div className="row" style={{ gap: 6, alignItems: "flex-start" }}>
                <Icon name="check" size={18} color="#04794e" />
                <span className="small">등기사항증명서로 소유자를 확인했어요{l.owner_verified_at ? ` (${l.owner_verified_at.slice(0, 7).replace("-", ".")})` : ""}. 중개사 없이 소유자와 직접 이야기해요.</span>
              </div>
              <div className="notice small">
                직거래는 권리관계를 직접 확인해야 해요. 계약 전에 등기부등본을 새로 떼어 소유자·근저당·임차인을 확인하고, 필요하면 중개사나 법무사의 도움을 받으세요. 부동판은 거래를 중개하거나 보증하지 않아요.
              </div>
            </section>
          ) : (
          <section className="card stack contact">
            <div>
              <div className="kicker">중개사무소</div>
              <div className="office" style={{ marginTop: 4 }}>{l.broker_office}</div>
            </div>
            <dl className="kv">
              <dt>대표</dt><dd>{l.broker_name}</dd>
              <dt>등록번호</dt><dd>{l.broker_reg_no}</dd>
              <dt>소재지</dt><dd>{l.broker_address}</dd>
              <dt>전화</dt><dd>{l.broker_phone}</dd>
            </dl>
            <a className="btn primary lg block" href={`tel:${l.broker_phone}`} onClick={call}><Icon name="phone" size={18} /> 전화하기</a>
            <p className="tiny muted">이 매물은 위 개업공인중개사가 직접 등록했어요. 부동판은 거래를 중개하지 않아요.</p>
          </section>
          )}
          {l.status === "active" && !data.mine && (
            <section className="card stack" id="inquiry">
              <h2>문의 남기기</h2>
              <InquiryForm id={l.id} owner={owner} />
            </section>
          )}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <ReportButton type="listing" id={l.id} label="허위매물 신고" />
          </div>
        </aside>
      </div>
      {/* 휴대폰: 아래에 늘 떠 있는 문의 바 */}
      {l.status === "active" && !data.mine && (
        <div className="ld-cta">
          <div className="ld-cta-price">
            <span>{owner ? "소유자 직접" : l.broker_office}</span>
            <b>{priceText(l)}</b>
          </div>
          {!owner && l.broker_phone && (
            <a className="btn lg" href={`tel:${l.broker_phone}`} onClick={call} aria-label="전화하기"><Icon name="phone" size={18} /></a>
          )}
          <button className="btn brand lg" onClick={() => document.getElementById("inquiry")?.scrollIntoView({ behavior: "smooth", block: "start" })}>문의하기</button>
        </div>
      )}
    </main>
  );
}
