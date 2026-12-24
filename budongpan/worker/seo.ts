// 화면 페이지를 처음 열 때(검색 로봇·카카오톡/문자 링크 미리보기 포함) HTML 의 제목·설명·공유 정보를
// 페이지에 맞게 바꿔서 내보냅니다. 화면 자체는 그대로 SPA 라서, 여기서는 <head> 만 고칩니다.
import { CHAT_ROOMS, DEAL_TYPES, LOUNGES, PROPERTY_TYPES, formatManwon, labelOf, loungeGroup, pyeong } from "../shared/constants";
import { DEFAULT_DESC, MARKET_CLOSED_META, MARKET_PATH, type Meta, SITE_NAME, clip, staticMeta } from "../shared/seo";
import type { AreaStats } from "../shared/areaStats";
import type { Env } from "./lib/util";
import { areaData, pickArea } from "./routes/lounge";

type PageMeta = Meta & { noindex?: boolean };

async function listingMeta(env: Env, id: number): Promise<PageMeta> {
  const l = await env.DB.prepare(
    `SELECT title, address, price, monthly_rent, deal_type, property_type, land_area, floor_area, seller_kind, status
     FROM listings WHERE id = ? AND status IN ('active', 'closed')`,
  )
    .bind(id)
    .first<{
      title: string; address: string; price: number; monthly_rent: number | null; deal_type: string; property_type: string;
      land_area: number | null; floor_area: number | null; seller_kind: string; status: string;
    }>();
  if (!l) return { title: `매물 | ${SITE_NAME}`, desc: DEFAULT_DESC, noindex: true };
  const price = l.deal_type === "monthly" ? `${formatManwon(l.price)} / ${formatManwon(l.monthly_rent)}` : formatManwon(l.price);
  const facts = [
    `${labelOf(PROPERTY_TYPES, l.property_type)} ${labelOf(DEAL_TYPES, l.deal_type)} ${price}`,
    l.land_area ? `대지 ${pyeong(l.land_area)}` : "",
    l.floor_area ? `연면적 ${pyeong(l.floor_area)}` : "",
  ].filter(Boolean);
  const who = l.seller_kind === "owner" ? "소유자가 직접 올린 매물" : "인증한 중개사가 올린 매물";
  return {
    title: `${l.status === "closed" ? "[거래 완료] " : ""}${l.title} · ${price} | ${SITE_NAME}`,
    desc: clip(`${l.address} · ${facts.join(" · ")}. ${who}이에요. 필지 정보와 주변 실거래가를 같이 보세요.`),
  };
}

async function postMeta(env: Env, id: number): Promise<PageMeta> {
  const p = await env.DB.prepare("SELECT lounge, title, body FROM posts WHERE id = ? AND status = 'visible'")
    .bind(id)
    .first<{ lounge: string; title: string; body: string }>();
  if (!p) return { title: `커뮤니티 | ${SITE_NAME}`, desc: DEFAULT_DESC, noindex: true };
  const g = loungeGroup(p.lounge);
  // 업계 라운지 글은 공개 읽기를 켠 경우에만 검색에 올려요. 토픽·모임 글은 언제나 공개
  if (g === "industry" && env.LOUNGE_PUBLIC_READ !== "1") return { title: `업계 라운지 | ${SITE_NAME}`, desc: DEFAULT_DESC, noindex: true };
  return { title: `${p.title} · ${labelOf(LOUNGES, p.lounge)} ${g === "open" ? "모임" : g === "topic" ? "토픽" : "라운지"} | ${SITE_NAME}`, desc: clip(p.body) };
}

// 동네 화면: 매매 3건 이상인 동네는 검색 결과에서도 실거래·공실률이 보이게 (구를 안 적으면 첫 번째 구 기준)
export function areaMeta(area: string, s: AreaStats | null): PageMeta {
  const x = s?.items.find((i) => area.includes(i.gu)) ?? s?.items[0]; // "은평구 신사동"이면 은평구
  if (!s || !x || x.n < 3) return { title: `${area} 이야기 · 상권·공실·임대료 동네 커뮤니티 | ${SITE_NAME}`, desc: `${area} 건물주·임차인·이웃이 나누는 상권·공실·임대료 이야기를 모았어요.` };
  const ym = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(4))}월`;
  // 상권이 여럿이면 하나를 대표로 고르지 않고 범위로 보여 줘요
  const mids = x.rent.filter((a) => a.mid);
  const vac = mids.map((a) => a.mid!.vac).sort((a, b) => a - b).map((v) => v.toFixed(1));
  const range = [...new Set([vac[0], vac[vac.length - 1]])].join("~");
  return {
    title: `${s.area} 이야기 · 건물 실거래${x.rent.length ? "·상권 공실률" : ""} | ${SITE_NAME}`,
    desc: `서울 ${x.gu} ${s.area} 건물주·임차인·이웃 이야기와 숫자를 모았어요. 상업·업무용 건물 매매 ${x.n}건(국토교통부 신고, ${ym(s.months[0])}~${ym(s.months[s.months.length - 1])} 계약분)${x.land ? `, 대지 3.3㎡당 매매가 중간값 ${formatManwon(x.land)}` : ""}.${mids.length ? ` ${mids.length > 1 ? "주변" : mids[0].name} 상권 중대형 상가 공실률 ${range}%(한국부동산원 ${s.rentLabel}).` : ""}`,
  };
}

async function metaFor(env: Env, path: string): Promise<PageMeta | null> {
  const market = env.MARKET_OPEN === "1";
  if (!market && MARKET_PATH.test(path)) return { ...MARKET_CLOSED_META, noindex: true };
  const s = staticMeta(path, { market });
  if (s) return s;
  let m: RegExpMatchArray | null;
  if ((m = path.match(/^\/listings\/(\d{1,10})\/?$/))) return listingMeta(env, Number(m[1]));
  if ((m = path.match(/^\/lounge\/post\/(\d{1,10})\/?$/))) return postMeta(env, Number(m[1]));
  if ((m = path.match(/^\/lounge\/area\/([^/]{1,80})\/?$/))) {
    let area = "";
    try {
      area = decodeURIComponent(m[1]).trim().slice(0, 12);
    } catch {
      return null;
    }
    if (!/^[가-힣A-Za-z0-9 ·]+$/.test(area)) return null;
    // 숫자를 못 받아도 화면은 바로 열려야 해서 2초만 기다려요
    const stats = await areaData(2000).then((d) => pickArea(d, area)).catch(() => null);
    return areaMeta(area, stats);
  }
  if (/^\/lounge\/chat\/?$/.test(path)) {
    return { title: `실시간 채팅방 · 부동산 수다방, 건물주·임차인방, 업계 라운지 채팅방 | ${SITE_NAME}`, desc: "방에 들어가면 바로 대화해요. 이름 없이 업종·연차나 고른 역할만 보여요. 회원이 직접 만든 모임도 있어요." };
  }
  if ((m = path.match(/^\/lounge\/chat\/([a-z]+)\/?$/))) {
    const r = CHAT_ROOMS.find((x) => x.id === m![1]);
    if (r) return { title: `${r.label} · 실시간 채팅 | ${SITE_NAME}`, desc: `${r.desc}. 이름 없이 업종·연차나 역할만 보여요.` };
  }
  if ((m = path.match(/^\/lounge\/([a-z]+)\/?$/))) {
    const l = LOUNGES.find((x) => x.id === m![1]);
    if (l?.group === "topic") return { title: `${l.label} 토픽 · 부동산 익명 커뮤니티 | ${SITE_NAME}`, desc: `${l.desc}. 누구나 읽고, 가입하면 써요. 이름 없이 업종·연차나 고른 역할만 보여요.` };
    if (l?.group === "open") return { title: `${l.label} 모임 · 건물주·임차인 커뮤니티 | ${SITE_NAME}`, desc: `${l.desc}. 누구나 읽고, 가입하면 써요. 이름 없이 고른 역할만 보여요.` };
    if (l) return { title: `${l.label} 라운지 · 업계 익명 라운지 | ${SITE_NAME}`, desc: `${l.desc}. 업계 인증한 사람만 들어가고, 업종·연차만 보이는 익명 라운지예요.` };
  }
  // 글쓰기·수정 같은 화면은 검색에 올리지 않아요
  if (/^\/(listings\/new|listings\/\d+\/edit|lounge\/write|lounge\/post\/\d+\/edit|lounge\/chat\/new|lounge\/chat\/g\/[a-z0-9]+(?:\/edit)?|signup\/kakao|signup\/google)\/?$/.test(path)) {
    return { title: `${SITE_NAME}`, desc: DEFAULT_DESC, noindex: true };
  }
  return null;
}

export async function seoPage(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const asset = await env.ASSETS.fetch(new Request(new URL("/", url), { method: req.method }));
  if (!asset.ok || !(asset.headers.get("content-type") || "").includes("text/html")) return asset;
  let meta: PageMeta | null = null;
  try {
    meta = await metaFor(env, url.pathname);
  } catch (e) {
    console.error("seo meta failed", e); // DB 문제가 있어도 화면은 열려야 해요
  }
  if (!meta) return asset;
  const site = env.SITE_URL || url.origin;
  const canonical = site + (url.pathname.replace(/\/+$/, "") || "/");
  const m = meta;
  const setContent = (v: string) => ({ element: (el: Element) => void el.setAttribute("content", v) });
  let rw = new HTMLRewriter()
    .on("title", { element: (el) => void el.setInnerContent(m.title) })
    .on('meta[name="description"]', setContent(m.desc))
    .on('meta[property="og:title"]', setContent(m.title))
    .on('meta[property="og:description"]', setContent(m.desc))
    .on('meta[property="og:url"]', setContent(canonical))
    .on('meta[name="twitter:title"]', setContent(m.title))
    .on('meta[name="twitter:description"]', setContent(m.desc))
    .on('link[rel="canonical"]', { element: (el) => void el.setAttribute("href", canonical) });
  if (m.noindex) rw = rw.on("head", { element: (el) => void el.append('<meta name="robots" content="noindex" />', { html: true }) });
  const res = rw.transform(asset);
  const out = new Response(res.body, res);
  out.headers.delete("ETag");
  out.headers.delete("Content-Length");
  out.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return out;
}
