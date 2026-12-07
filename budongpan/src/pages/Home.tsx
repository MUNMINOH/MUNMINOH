import { Link } from "react-router-dom";
import { DEAL_TYPES, EMPLOYMENT_TYPES, JOB_ROLES, LOUNGES, PROPERTY_TYPES, formatManwon, labelOf, pyeong } from "../../shared/constants";
import { api, type JobSummary, type ListingSummary, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, Icon, Loading, timeAgo, useAsync } from "../components/ui";

type HomeData = { hot: PostSummary[]; latest: PostSummary[]; listings: ListingSummary[]; jobs: JobSummary[] };

export function priceText(l: Pick<ListingSummary, "deal_type" | "price" | "monthly_rent">) {
  if (l.deal_type === "monthly") return `${formatManwon(l.price)} / ${formatManwon(l.monthly_rent)}`;
  return formatManwon(l.price);
}

export default function Home() {
  const { me } = useAuth();
  const { data, loading } = useAsync(() => api.get<HomeData>("/home"), []);
  const posts = data ? (data.hot.length >= 3 ? data.hot : data.latest) : [];
  return (
    <main className="page">
      <section className="hero">
        <h1>부동산 업계 사람들이<br />모이는 판</h1>
        <p>토지·건물 데이터 지도, 업계 인증 익명 라운지, 업계 전용 채용을 한곳에서 봐요. 지도와 채용은 로그인 없이 누구나 볼 수 있어요.</p>
        <div className="hero-actions">
          <Link className="btn brand lg" to="/map"><Icon name="map" /> 지도 열기</Link>
          <Link className="btn lg" to="/lounge"><Icon name="chat" /> 라운지</Link>
          {!me?.lounge && <Link className="btn lg" to="/verify"><Icon name="shield" /> 업계 인증</Link>}
        </div>
      </section>

      <div className="feature-cards">
        <Link to="/map" className="feature">
          <div className="ico" style={{ background: "#eaf0ff" }}><Icon name="map" color="#2557d6" /></div>
          <h3>데이터 지도</h3>
          <p>필지를 누르면 용도지역·접한 도로·면적·사용승인을 바로 봐요.</p>
        </Link>
        <Link to="/map?stay=1" className="feature">
          <div className="ico" style={{ background: "#fff0e8" }}><Icon name="bed" color="#c2410c" /></div>
          <h3>호스텔·숙박 매물</h3>
          <p>중개사가 호스텔·숙박으로 등록한 매물만 모아 봐요.</p>
        </Link>
        <Link to="/jobs" className="feature">
          <div className="ico" style={{ background: "#e3f6ee" }}><Icon name="work" color="#12805c" /></div>
          <h3>업계 채용</h3>
          <p>중개법인·시행사·운용사 공고를 업종·직무별로 봐요.</p>
        </Link>
      </div>

      <div className="grid c2" style={{ marginTop: 28 }}>
        <section className="card">
          <div className="section-title">
            <h2>{data?.hot.length && data.hot.length >= 3 ? "이번 주 라운지 인기글" : "라운지 새 글"}</h2>
            <Link to="/lounge">전체 보기</Link>
          </div>
          {loading ? <Loading /> : posts.length ? (
            <div className="list">
              {posts.map((p) => (
                <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
                  <div className="row" style={{ marginBottom: 4 }}>
                    <span className="badge">{labelOf(LOUNGES, p.lounge)}</span>
                  </div>
                  <div className="li-title">{p.title}</div>
                  <div className="li-meta">
                    <AuthorTag industry={p.author_industry} years={p.author_years} />
                    <span>댓글 {p.comment_count}</span>
                    <span>{timeAgo(p.created_at)}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : <Empty>아직 글이 없어요. 첫 글을 남겨 주세요.</Empty>}
        </section>

        <section className="card">
          <div className="section-title">
            <h2>새 매물</h2>
            <Link to="/map">지도에서 보기</Link>
          </div>
          {loading ? <Loading /> : data?.listings.length ? (
            <div className="list">
              {data.listings.map((l) => (
                <Link key={l.id} to={`/listings/${l.id}`} className="list-item">
                  <div className="row" style={{ marginBottom: 4 }}>
                    <span className="badge">{labelOf(PROPERTY_TYPES, l.property_type)}</span>
                    <span className="badge blue">{labelOf(DEAL_TYPES, l.deal_type)}</span>
                    {!!l.is_stay && <span className="badge brand">호스텔·숙박</span>}
                  </div>
                  <div className="row between">
                    <div className="li-title grow">{l.title}</div>
                    <b className="nowrap">{priceText(l)}</b>
                  </div>
                  <div className="li-meta">
                    <span>{l.address}</span>
                    {l.land_area ? <span>대지 {pyeong(l.land_area)}</span> : null}
                  </div>
                </Link>
              ))}
            </div>
          ) : <Empty>등록된 매물이 없어요. 중개사님이라면 첫 매물을 올려 주세요.</Empty>}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="section-title">
          <h2>새 채용 공고</h2>
          <Link to="/jobs">전체 보기</Link>
        </div>
        {loading ? <Loading /> : data?.jobs.length ? (
          <div className="grid c3">
            {data.jobs.map((j) => (
              <Link key={j.id} to={`/jobs/${j.id}`} className="card flat pad-sm">
                <div className="muted small">{j.company_name}</div>
                <div className="li-title" style={{ marginTop: 2 }}>{j.title}</div>
                <div className="li-meta">
                  <span className="badge green">{labelOf(JOB_ROLES, j.role)}</span>
                  <span>{labelOf(EMPLOYMENT_TYPES, j.employment_type)}</span>
                  <span>{j.location}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : <Empty>아직 공고가 없어요.</Empty>}
      </section>
    </main>
  );
}
