import { Hono } from "hono";
import { DEAL_TYPES, PROPERTY_TYPES, ZONINGS, isExclusive, kstToday, mentionsExclusive, promoPhase } from "../../shared/constants";
import { requireSeller, requireUser, assertCanWrite } from "../lib/auth";
import { type AppEnv, type C, body, clientIp, fail, int, isDev, josa, oneOf, randomToken, rateLimit, sha256, str } from "../lib/util";
import { DOC_TYPES, MAX_DOC } from "./verify";

const r = new Hono<AppEnv>();

// 성과 리포트용 하루 집계 (한국 날짜)
function bumpDaily(c: C, id: number, col: "views" | "calls" | "inquiries") {
  const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  return c.env.DB.prepare(
    `INSERT INTO listing_daily (listing_id, d, ${col}) VALUES (?, ?, 1)
     ON CONFLICT(listing_id, d) DO UPDATE SET ${col} = ${col} + 1`,
  ).bind(id, d);
}

const LIST_COLS = `l.id, l.title, l.property_type, l.deal_type, l.price, l.monthly_rent, l.land_area, l.floor_area,
  l.floors_above, l.floors_below, l.approval_date, l.zoning, l.address, l.lat, l.lng, l.is_stay, l.status, l.seller_kind, l.exclusive_until, l.created_at`;

function csv(v: string | undefined) {
  return (v || "").split(",").map((s) => s.trim()).filter(Boolean);
}

// 지도 화면의 매물 목록. 지도에 보이는 영역(bbox) 안에서 필터에 맞는 것만.
r.get("/", async (c) => {
  const q = c.req.query();
  const where = ["l.status = 'active'"];
  const args: (string | number)[] = [];
  if (q.bbox) {
    const [s, w, n, e] = q.bbox.split(",").map(Number);
    if ([s, w, n, e].every(Number.isFinite)) {
      where.push("l.lat BETWEEN ? AND ? AND l.lng BETWEEN ? AND ?");
      args.push(s, n, w, e);
    }
  }
  const types = csv(q.type).filter((t) => PROPERTY_TYPES.some((p) => p.id === t));
  if (types.length) {
    where.push(`l.property_type IN (${types.map(() => "?").join(",")})`);
    args.push(...types);
  }
  const deals = csv(q.deal).filter((t) => DEAL_TYPES.some((p) => p.id === t));
  if (deals.length) {
    where.push(`l.deal_type IN (${deals.map(() => "?").join(",")})`);
    args.push(...deals);
  }
  const numFilter = (key: string, sql: string) => {
    const v = Number(q[key]);
    if (q[key] !== undefined && q[key] !== "" && Number.isFinite(v)) {
      where.push(sql);
      args.push(v);
    }
  };
  numFilter("priceMin", "l.price >= ?");
  numFilter("priceMax", "l.price <= ?");
  numFilter("areaMin", "COALESCE(l.floor_area, l.land_area) >= ?");
  numFilter("areaMax", "COALESCE(l.floor_area, l.land_area) <= ?");
  numFilter("landMin", "l.land_area >= ?");
  numFilter("approvalFrom", "CAST(substr(l.approval_date, 1, 4) AS INTEGER) >= ?");
  if (q.stay === "1") where.push("l.is_stay = 1");
  const zonings = csv(q.zoning).filter((z) => (ZONINGS as readonly string[]).includes(z));
  if (zonings.length) {
    where.push(`l.zoning IN (${zonings.map(() => "?").join(",")})`);
    args.push(...zonings);
  }
  const order = q.sort === "price_asc" ? "l.price ASC" : q.sort === "price_desc" ? "l.price DESC" : "l.created_at DESC";
  const limit = Math.min(Number(q.limit) || 300, 500);
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLS}, u.broker_office FROM listings l JOIN users u ON u.id = l.broker_id
     WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${limit}`,
  )
    .bind(...args)
    .all();
  return c.json({ items: results });
});

r.get("/mine", async (c) => {
  const u = requireSeller(c);
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLS}, l.views, l.call_clicks, l.review_note,
       (SELECT COUNT(*) FROM inquiries i WHERE i.listing_id = l.id) AS inquiry_count,
       (SELECT COUNT(*) FROM inquiries i WHERE i.listing_id = l.id AND i.read_at IS NULL) AS unread_count
     FROM listings l WHERE l.broker_id = ? ORDER BY l.created_at DESC`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

// 관심 매물 목록 (내 정보 → 관심 매물)
r.get("/favorites", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLS}, f.created_at AS favorited_at FROM favorites f JOIN listings l ON l.id = f.listing_id
     WHERE f.user_id = ? AND l.status IN ('active', 'closed') ORDER BY f.created_at DESC LIMIT 200`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

// 내가 담은 관심 매물 번호만 (목록·지도·카드의 하트 표시용)
r.get("/favorites/ids", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare("SELECT listing_id FROM favorites WHERE user_id = ? LIMIT 500")
    .bind(u.id)
    .all<{ listing_id: number }>();
  return c.json({ ids: results.map((x) => x.listing_id) });
});

// 관심 매물 담기/빼기 (누를 때마다 바뀜)
r.post("/:id/favorite", async (c) => {
  const u = requireUser(c);
  const id = Number(c.req.param("id"));
  const l = await c.env.DB.prepare("SELECT status FROM listings WHERE id = ?").bind(id).first<{ status: string }>();
  if (!l || (l.status !== "active" && l.status !== "closed")) fail(404, "not_found", "매물을 찾을 수 없어요");
  const del = await c.env.DB.prepare("DELETE FROM favorites WHERE user_id = ? AND listing_id = ?").bind(u.id, id).run();
  if (del.meta.changes) return c.json({ favorited: false });
  const n = await c.env.DB.prepare("SELECT COUNT(*) n FROM favorites WHERE user_id = ?").bind(u.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= 200) fail(400, "too_many", "관심 매물은 200개까지 담을 수 있어요");
  await c.env.DB.prepare("INSERT INTO favorites (user_id, listing_id) VALUES (?, ?)").bind(u.id, id).run();
  return c.json({ favorited: true });
});

// 중개사 성과 리포트: 최근 N일 매물별·날짜별 조회·전화·문의
r.get("/report", async (c) => {
  const u = requireSeller(c);
  const days = Math.min(Math.max(Number(c.req.query("days")) || 30, 7), 90);
  const since = new Date(Date.now() + 9 * 3600e3 - (days - 1) * 86400e3).toISOString().slice(0, 10);
  const [daily, per] = await Promise.all([
    c.env.DB.prepare(
      `SELECT d.d, SUM(d.views) AS views, SUM(d.calls) AS calls, SUM(d.inquiries) AS inquiries
       FROM listing_daily d JOIN listings l ON l.id = d.listing_id
       WHERE l.broker_id = ? AND d.d >= ? GROUP BY d.d ORDER BY d.d`,
    ).bind(u.id, since).all(),
    c.env.DB.prepare(
      `SELECT l.id, l.title, l.status, l.deal_type, l.price, l.monthly_rent,
         COALESCE(SUM(d.views), 0) AS views, COALESCE(SUM(d.calls), 0) AS calls, COALESCE(SUM(d.inquiries), 0) AS inquiries
       FROM listings l LEFT JOIN listing_daily d ON d.listing_id = l.id AND d.d >= ?
       WHERE l.broker_id = ? GROUP BY l.id ORDER BY views DESC`,
    ).bind(since, u.id).all(),
  ]);
  return c.json({ days, since, daily: daily.results, listings: per.results });
});

r.get("/inquiries", async (c) => {
  const u = requireSeller(c);
  const { results } = await c.env.DB.prepare(
    `SELECT i.id, i.listing_id, l.title AS listing_title, i.name, i.phone, i.message, i.read_at, i.created_at
     FROM inquiries i JOIN listings l ON l.id = i.listing_id WHERE l.broker_id = ? ORDER BY i.id DESC LIMIT 200`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

r.post("/inquiries/:id/read", async (c) => {
  const u = requireSeller(c);
  await c.env.DB.prepare(
    `UPDATE inquiries SET read_at = datetime('now') WHERE id = ? AND read_at IS NULL
     AND listing_id IN (SELECT id FROM listings WHERE broker_id = ?)`,
  )
    .bind(Number(c.req.param("id")), u.id)
    .run();
  return c.json({ ok: true });
});

r.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const u = c.get("user");
  const row = await c.env.DB.prepare(
    `SELECT l.*, u.broker_office, u.broker_reg_no, u.broker_name, u.broker_phone, u.broker_address, u.owner_verified_at
     FROM listings l JOIN users u ON u.id = l.broker_id WHERE l.id = ?`,
  )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) fail(404, "not_found", "매물을 찾을 수 없어요");
  const mine = u && (u.id === row!.broker_id || u.role === "admin");
  if (row!.status === "hidden" && !mine) fail(404, "not_found", "비공개 처리된 매물이에요");
  if ((row!.status === "review" || row!.status === "rejected") && !mine) fail(404, "not_found", "아직 공개되지 않은 매물이에요");
  if (!mine && row!.status === "active") {
    c.executionCtx.waitUntil(c.env.DB.batch([c.env.DB.prepare("UPDATE listings SET views = views + 1 WHERE id = ?").bind(id), bumpDaily(c, id, "views")]));
  }
  const { call_clicks, views, review_note, ...pub } = row!;
  const fav = u ? await c.env.DB.prepare("SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?").bind(u.id, id).first() : null;
  return c.json({ item: mine ? row : pub, mine: !!mine, own: !!u && u.id === row!.broker_id, favorited: !!fav });
});

function readListing(b: Record<string, unknown>) {
  const deal = oneOf(b.deal_type, DEAL_TYPES, "거래 유형");
  const lat = int(b.lat, { min: 33, max: 39, required: true, name: "위치" })!;
  const lng = int(b.lng, { min: 124, max: 132, required: true, name: "위치" })!;
  const approval = str(b.approval_date, 10);
  if (approval && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(approval)) fail(400, "bad_date", "사용승인일은 2015-03-01처럼 써 주세요");
  const zoning = str(b.zoning, 30);
  if (zoning && !(ZONINGS as readonly string[]).includes(zoning)) fail(400, "bad_zoning", "용도지역을 목록에서 골라 주세요");
  return {
    title: str(b.title, 60, { required: true, name: "제목" }),
    property_type: oneOf(b.property_type, PROPERTY_TYPES, "매물 유형"),
    deal_type: deal,
    price: int(b.price, { min: 0, max: 100_000_000, required: true, name: deal === "sale" ? "매매가" : "보증금" }),
    monthly_rent: deal === "monthly" ? int(b.monthly_rent, { min: 0, max: 10_000_000, required: true, name: "월세" }) : null,
    land_area: int(b.land_area, { min: 0, max: 10_000_000, name: "대지면적" }),
    floor_area: int(b.floor_area, { min: 0, max: 10_000_000, name: "연면적" }),
    floors_above: int(b.floors_above, { min: 0, max: 200, name: "지상 층수" }),
    floors_below: int(b.floors_below, { min: 0, max: 30, name: "지하 층수" }),
    approval_date: approval || null,
    zoning: zoning || null,
    road: str(b.road, 40) || null,
    address: str(b.address, 120, { required: true, name: "소재지" }),
    lat,
    lng,
    pnu: /^\d{19}$/.test(String(b.pnu || "")) ? String(b.pnu) : null,
    is_stay: b.is_stay ? 1 : 0,
    description: str(b.description, 4000),
  };
}

// 매물 등록
//  - 개업공인중개사: 바로 공개 (공인중개사법 제18조의2 표시·광고 명시사항은 사무소 정보로 함께 표시)
//  - 건물주(소유자): 자기 부동산을 직접 내놓는 것(중개 아님). 운영자가 인증한 부동산과 같은지 검수한 뒤 공개
//  운영자가 대신 올리는 경로는 없습니다.
r.post("/", async (c) => {
  const u = requireSeller(c);
  assertCanWrite(u);
  if (u.role === "admin") fail(403, "operator_no_listings", "운영자 계정으로는 매물을 올릴 수 없어요");
  await rateLimit(c, "listing_create", String(u.id), 50, 60 * 24);
  const b = await body(c);
  const seller = u.broker_verified_at ? "broker" : "owner";
  if (b.confirmTruth !== true) fail(400, "confirm_required", seller === "broker" ? "실제로 중개 의뢰를 받은 매물인지 확인해 주세요" : "본인 소유 부동산인지 확인해 주세요");
  if (seller === "owner") {
    const open = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM listings WHERE broker_id = ? AND status IN ('active', 'review')")
      .bind(u.id)
      .first<{ n: number }>();
    if ((open?.n ?? 0) >= 3) fail(400, "owner_limit", "건물주 직접 매물은 한 번에 3개까지 올릴 수 있어요");
  }
  const l = readListing(b);
  if (mentionsExclusive(l.title, l.description)) noExclusiveYet();
  const row = await c.env.DB.prepare(
    `INSERT INTO listings (broker_id, seller_kind, status, title, property_type, deal_type, price, monthly_rent, land_area, floor_area,
       floors_above, floors_below, approval_date, zoning, road, address, lat, lng, pnu, is_stay, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(u.id, seller, seller === "owner" ? "review" : "active", l.title, l.property_type, l.deal_type, l.price, l.monthly_rent, l.land_area, l.floor_area,
      l.floors_above, l.floors_below, l.approval_date, l.zoning, l.road, l.address, l.lat, l.lng, l.pnu, l.is_stay, l.description)
    .first<{ id: number }>();
  // 오픈 기념 이벤트 기간에 매물을 올린 인증 중개사는 얼리버드 (유료 전환 후 3개월 100% 할인). 건물주는 검수 승인 때 확정(admin.ts)
  let earlyBird = false;
  const today = isDev(c.env) && c.env.PROMO_TODAY ? c.env.PROMO_TODAY : kstToday();
  if (seller === "broker" && promoPhase(today) === "on" && !u.early_bird_at) {
    await c.env.DB.prepare("UPDATE users SET early_bird_at = datetime('now') WHERE id = ? AND early_bird_at IS NULL").bind(u.id).run();
    earlyBird = true;
  }
  return c.json({ id: row!.id, review: seller === "owner", earlyBird });
});

async function ownListing(c: C, id: number) {
  const u = requireSeller(c);
  const row = await c.env.DB.prepare("SELECT id, status, seller_kind, exclusive_until, address, pnu FROM listings WHERE id = ? AND broker_id = ?")
    .bind(id, u.id)
    .first<{ status: string; seller_kind: string; exclusive_until: string | null; address: string | null; pnu: string | null }>();
  if (!row) fail(404, "not_found", "내 매물이 아니에요");
  return row!;
}

r.put("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const cur = await ownListing(c, id);
  assertCanWrite(requireUser(c));
  const l = readListing(await body(c));
  // 주소·필지가 바뀌면 운영자가 확인한 부동산이 아니므로 전속 표시를 내려요
  const moved = (l.address ?? null) !== (cur.address ?? null) || (l.pnu ?? null) !== (cur.pnu ?? null);
  const exclusiveUntil = moved ? null : cur.exclusive_until;
  if (mentionsExclusive(l.title, l.description) && !isExclusive(exclusiveUntil)) noExclusiveYet();
  // 건물주 매물은 고치면 다시 검수 (공개 뒤 다른 부동산으로 바꿔치기 막기)
  // 중개사 매물이 '반려'인 경우는 전속 계약이 끝났는데 '전속' 문구가 남았을 때뿐(index.ts cleanup): 문구를 지우면 다시 공개
  const nextStatus =
    cur.seller_kind === "owner" && cur.status !== "hidden" && cur.status !== "closed" ? "review"
    : cur.seller_kind === "broker" && cur.status === "rejected" ? "active"
    : cur.status;
  await c.env.DB.prepare(
    `UPDATE listings SET status=?, exclusive_until=?, review_note=CASE WHEN ? = 'active' THEN NULL ELSE review_note END, title=?, property_type=?, deal_type=?, price=?, monthly_rent=?, land_area=?, floor_area=?,
       floors_above=?, floors_below=?, approval_date=?, zoning=?, road=?, address=?, lat=?, lng=?, pnu=?, is_stay=?, description=?,
       updated_at=datetime('now') WHERE id = ?`,
  )
    .bind(nextStatus, exclusiveUntil, nextStatus, l.title, l.property_type, l.deal_type, l.price, l.monthly_rent, l.land_area, l.floor_area,
      l.floors_above, l.floors_below, l.approval_date, l.zoning, l.road, l.address, l.lat, l.lng, l.pnu, l.is_stay, l.description, id)
    .run();
  return c.json({ ok: true, review: nextStatus === "review", exclusiveCleared: moved && !!cur.exclusive_until });
});

function noExclusiveYet(): never {
  return fail(400, "exclusive_unverified", "제목이나 설명에 '전속'을 쓰려면 먼저 매물 화면에서 전속중개계약서를 내고 운영자 확인을 받아 주세요");
}

// 전속 표시 신청: 전속중개계약서 사본 + 등기사항전부증명서(의뢰인이 소유자인지 대조). 확인이 끝나면 서류는 바로 지워요.
r.get("/:id/exclusive", async (c) => {
  const id = Number(c.req.param("id"));
  await ownListing(c, id);
  const claim = await c.env.DB.prepare(
    "SELECT id, status, contract_start, contract_end, reject_reason, created_at FROM exclusive_claims WHERE listing_id = ? ORDER BY id DESC LIMIT 1",
  )
    .bind(id)
    .first();
  return c.json({ claim });
});

r.post("/:id/exclusive", async (c) => {
  const id = Number(c.req.param("id"));
  const cur = await ownListing(c, id);
  const u = requireUser(c);
  assertCanWrite(u);
  if (cur.seller_kind !== "broker") fail(400, "broker_only", "전속 표시는 중개사 매물에만 붙일 수 있어요");
  if (cur.status !== "active") fail(400, "not_active", "공개 중인 매물만 신청할 수 있어요");
  await rateLimit(c, "exclusive_claim", String(u.id), 20, 60 * 24);
  const pending = await c.env.DB.prepare("SELECT 1 FROM exclusive_claims WHERE listing_id = ? AND status = 'pending'").bind(id).first();
  if (pending) fail(409, "already_pending", "이미 확인 중인 신청이 있어요");
  const form = await c.req.formData().catch(() => fail(400, "bad_form", "요청 형식이 잘못됐어요"));
  if (form.get("confirm") !== "1") fail(400, "confirm_required", "의뢰인과 전속중개계약을 맺었고, 계약서 사본을 낸다는 것을 의뢰인에게 알렸는지 확인해 주세요");
  const date = (k: string, name: string) => {
    const v = str(form.get(k), 10, { required: true, name });
    // 2026-02-31처럼 없는 날짜도 걸러요 (Date.parse는 3월 3일로 넘겨 버림)
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
    if (!ok) fail(400, "bad_date", `${josa(name, "을", "를")} 2026-12-01처럼 써 주세요`);
    return v;
  };
  const start = date("start", "계약일");
  const end = date("end", "유효기간 만료일");
  const today = kstToday();
  if (start > today) fail(400, "future_start", "계약일(계약서 작성일)은 오늘이나 그 전이어야 해요");
  if (end <= start) fail(400, "bad_period", "유효기간 만료일이 계약일보다 뒤여야 해요");
  if (end < today) fail(400, "expired", "이미 끝난 계약이에요");
  if (Date.parse(end) - Date.parse(start) > 366 * 86_400_000) fail(400, "too_long", "전속 표시는 계약 기간 1년까지만 받아요");
  const file = (k: string, name: string) => {
    const f = form.get(k);
    if (!(f instanceof File) || !f.size) fail(400, "file_required", `${josa(name, "을", "를")} 올려 주세요`);
    const ff = f as File;
    if (ff.size > MAX_DOC) fail(400, "file_too_big", "파일은 5MB까지 올릴 수 있어요");
    const ext = DOC_TYPES[ff.type];
    if (!ext) fail(400, "bad_file_type", "JPG·PNG·PDF 파일만 올릴 수 있어요");
    return { f: ff, ext: ext! };
  };
  const contract = file("contract", "전속중개계약서");
  const registry = file("registry", "등기사항전부증명서");
  const ck = `exclusive/${u.id}/${id}-contract-${randomToken(12)}.${contract.ext}`;
  const rk = `exclusive/${u.id}/${id}-registry-${randomToken(12)}.${registry.ext}`;
  await c.env.DOCS.put(ck, contract.f.stream(), { httpMetadata: { contentType: contract.f.type } });
  await c.env.DOCS.put(rk, registry.f.stream(), { httpMetadata: { contentType: registry.f.type } });
  await c.env.DB.prepare(
    `INSERT INTO exclusive_claims (listing_id, user_id, contract_start, contract_end, contract_key, contract_type, registry_key, registry_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, u.id, start, end, ck, contract.f.type, rk, registry.f.type)
    .run();
  return c.json({ ok: true, status: "pending" });
});

// 거래 완료·다시 공개. 신고로 비공개된(hidden) 매물은 중개사가 직접 되살릴 수 없습니다.
r.post("/:id/status", async (c) => {
  const id = Number(c.req.param("id"));
  const cur = await ownListing(c, id);
  const b = await body(c);
  const status = oneOf(b.status, ["active", "closed"] as const, "상태");
  if (cur.status === "hidden") fail(403, "hidden_by_report", "신고를 확인한 결과 비공개된 매물이에요. 운영자에게 문의해 주세요");
  if (cur.status === "review" || cur.status === "rejected") fail(403, "under_review", "운영자 검수가 끝나야 공개할 수 있어요");
  await c.env.DB.prepare("UPDATE listings SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id).run();
  return c.json({ ok: true });
});

// 매수자 문의: 매물을 올린 중개사·건물주에게 바로 전달됩니다. 운영자는 거래를 알선하지 않아요.
r.post("/:id/inquiries", async (c) => {
  const id = Number(c.req.param("id"));
  const ipKey = await sha256(clientIp(c));
  await rateLimit(c, "inquiry", ipKey, 10, 60);
  const b = await body(c);
  if (b.agreePrivacy !== true) fail(400, "agree_required", "매물을 올린 분에게 연락처를 전달하는 데 동의해 주세요");
  const name = str(b.name, 30, { required: true, name: "이름" });
  const phone = str(b.phone, 20, { required: true, name: "연락처" });
  if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(phone.replace(/\s/g, ""))) fail(400, "bad_phone", "연락처를 010-1234-5678처럼 써 주세요");
  const message = str(b.message, 1000, { required: true, name: "문의 내용" });
  const l = await c.env.DB.prepare("SELECT id FROM listings WHERE id = ? AND status = 'active'").bind(id).first();
  if (!l) fail(404, "not_found", "문의할 수 없는 매물이에요");
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO inquiries (listing_id, user_id, name, phone, message) VALUES (?, ?, ?, ?, ?)")
      .bind(id, c.get("user")?.id ?? null, name, phone, message),
    bumpDaily(c, id, "inquiries"),
  ]);
  return c.json({ ok: true });
});

// 전화 버튼을 누른 횟수 (중개사 성과 리포트용)
r.post("/:id/call", async (c) => {
  const id = Number(c.req.param("id"));
  await rateLimit(c, "call", (await sha256(clientIp(c))) + ":" + id, 3, 60);
  const l = await c.env.DB.prepare("SELECT id FROM listings WHERE id = ? AND status = 'active'").bind(id).first();
  if (l) {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE listings SET call_clicks = call_clicks + 1 WHERE id = ?").bind(id),
      bumpDaily(c, id, "calls"),
    ]);
  }
  return c.json({ ok: true });
});

export default r;
