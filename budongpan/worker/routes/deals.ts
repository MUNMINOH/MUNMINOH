import { Hono } from "hono";
import { type AppEnv, type Env, clientIp, fail, isDev, rateLimit, sha256 } from "../lib/util";

// 실거래: 국토교통부 상업업무용 부동산 매매 신고 (공공데이터포털 RTMSDataSvcNrgTrade)
//   CADENCE 매거진(magazine/scripts/fetch_live.py)에서 실제로 쓰는 것과 같은 API·필드.
//   공개 자료는 지번 일부가 가려져 있어(예: 7**) 정확한 필지를 알 수 없습니다.
//   그래서 필지를 누르면 "같은 법정동의 최근 거래"를 보여 주고, 가려진 지번 패턴이 이 필지 본번과 맞는 거래에 표시를 합니다.

const r = new Hono<AppEnv>();
const API = "https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade";
const MONTHS = 24;

// 응답 필드명이 영문(신규)과 한글(구버전) 두 가지라 둘 다 받는다 (CADENCE 와 같은 표)
const FIELD: Record<string, string[]> = {
  amount: ["dealAmount", "거래금액"], year: ["dealYear", "년"], month: ["dealMonth", "월"], day: ["dealDay", "일"],
  dong: ["umdNm", "법정동"], use: ["buildingUse", "건물주용도"], btype: ["buildingType", "유형"],
  bar: ["buildingAr", "건물면적"], par: ["plottageAr", "대지면적"], built: ["buildYear", "건축년도"],
  floor: ["floor", "층"], zone: ["landUse", "용도지역"], cancel: ["cdealType", "해제여부"], jibun: ["jibun", "지번"],
};

export type Deal = {
  date: string; dong: string; jibun: string; amount: number; landArea: number | null; buildingArea: number | null;
  use: string; zone: string; built: string; floor: string; type: string;
};

const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
const num = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) && s.trim() !== "" ? n : null;
};

export function parseDealsXml(xml: string): Deal[] {
  if (/<OpenAPI_ServiceResponse/.test(xml) || /<errMsg>/.test(xml)) {
    throw new Error("실거래 API 오류: " + (xml.match(/<(?:errMsg|returnAuthMsg)>([^<]*)/)?.[1] ?? "알 수 없음"));
  }
  const code = xml.match(/<resultCode>([^<]*)<\/resultCode>/)?.[1]?.trim();
  if (code === undefined) throw new Error("실거래 API 응답 형식이 달라요");
  if (code !== "00" && code !== "000") throw new Error("실거래 API: " + (xml.match(/<resultMsg>([^<]*)/)?.[1] ?? code));
  const out: Deal[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item: Record<string, string> = {};
    for (const f of m[1].matchAll(/<([^\s>/]+)>([\s\S]*?)<\/\1>/g)) item[f[1]] = unxml(f[2]);
    const pick = (k: string) => FIELD[k].map((x) => item[x]).find((v) => v != null && v !== "") ?? "";
    if (pick("cancel") === "O") continue; // 해제된 거래
    const amount = num(pick("amount"));
    if (!amount) continue;
    out.push({
      date: `${pick("year")}-${pick("month").padStart(2, "0")}-${pick("day").padStart(2, "0")}`,
      dong: pick("dong"),
      jibun: pick("jibun"),
      amount,
      landArea: num(pick("par")),
      buildingArea: num(pick("bar")),
      use: pick("use"),
      zone: pick("zone"),
      built: pick("built"),
      floor: pick("floor"),
      type: pick("btype") || "일반",
    });
  }
  return out;
}

function monthsBack(n: number): string[] {
  const now = new Date(Date.now() + 9 * 3600e3);
  const out: string[] = [];
  let y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  for (let i = 0; i < n; i++) {
    out.push(`${y}${String(m).padStart(2, "0")}`);
    if (--m === 0) { m = 12; y--; }
  }
  return out;
}

// 최근 3달은 신고·해제가 계속 들어오니 하루, 그보다 오래된 달은 30일 동안 다시 받지 않습니다
function fresh(ymd: string, fetchedAt: string, recent: Set<string>) {
  const age = Date.now() - new Date(fetchedAt.replace(" ", "T") + "Z").getTime();
  return age < (recent.has(ymd) ? 86400e3 : 30 * 86400e3);
}

async function fetchMonth(env: Env, sgg: string, ymd: string): Promise<Deal[]> {
  const all: Deal[] = [];
  for (let page = 1; page <= 5; page++) {
    // 디코딩 키·인코딩 키 둘 다 받도록 % 는 다시 인코딩하지 않음 (CADENCE 와 같은 방식)
    const q = `serviceKey=${encodeURIComponent(env.DATA_GO_KR_KEY!).replace(/%25/g, "%")}&LAWD_CD=${sgg}&DEAL_YMD=${ymd}&numOfRows=1000&pageNo=${page}`;
    const res = await fetch(`${API}?${q}`);
    const xml = await res.text();
    const rows = parseDealsXml(xml);
    all.push(...rows);
    const total = Number(xml.match(/<totalCount>(\d+)<\/totalCount>/)?.[1] ?? 0);
    if (page * 1000 >= total) break;
  }
  return all;
}

async function dealsForSgg(env: Env, sgg: string): Promise<{ deals: Deal[]; failed: number }> {
  const months = monthsBack(MONTHS);
  const recent = new Set(months.slice(0, 3));
  const { results } = await env.DB.prepare(`SELECT ymd, rows, fetched_at FROM deal_cache WHERE sgg = ?`).bind(sgg).all<{ ymd: string; rows: string; fetched_at: string }>();
  const cached = new Map(results.map((x) => [x.ymd, x]));
  const deals: Deal[] = [];
  const todo: string[] = [];
  for (const ymd of months) {
    const c = cached.get(ymd);
    if (c && fresh(ymd, c.fetched_at, recent)) deals.push(...(JSON.parse(c.rows) as Deal[]));
    else todo.push(ymd);
  }
  let failed = 0;
  // 공공데이터포털에 한꺼번에 몰리지 않게 6개씩
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (ymd) => {
        try {
          const rows = await fetchMonth(env, sgg, ymd);
          deals.push(...rows);
          await env.DB.prepare(
            `INSERT INTO deal_cache (sgg, ymd, rows, fetched_at) VALUES (?, ?, ?, datetime('now'))
             ON CONFLICT(sgg, ymd) DO UPDATE SET rows = excluded.rows, fetched_at = excluded.fetched_at`,
          ).bind(sgg, ymd, JSON.stringify(rows)).run();
        } catch (e) {
          failed++;
          console.log("실거래", sgg, ymd, String((e as Error).message || e));
          const c = cached.get(ymd); // 실패하면 지난번 받아 둔 것이라도
          if (c) deals.push(...(JSON.parse(c.rows) as Deal[]));
        }
      }),
    );
  }
  return { deals, failed };
}

// 가려진 지번("7**", "73*-1")이 이 필지 본번·부번과 맞을 수 있는지
export function jibunMatches(masked: string, bun: number, ji: number): boolean {
  const m = masked.replace(/\s/g, "").replace(/^산/, "");
  if (!m || !/\d|\*/.test(m)) return false;
  const [mb, mj] = m.split("-");
  const re = (s: string) => new RegExp("^" + s.replace(/\*/g, "\\d") + "$");
  if (!re(mb).test(String(bun))) return false;
  if (mj !== undefined && ji && !re(mj).test(String(ji))) return false;
  return true;
}

function demoDeals(dong: string): Deal[] {
  const base = [
    ["2026-10-14", "7**", 980000, 412.1, 1820.5, "업무", "일반상업", "1997", "일반"],
    ["2026-08-02", "6**", 465000, 198.4, 702.3, "제2종근린생활", "제2종일반주거", "1992", "일반"],
    ["2026-05-21", "8**", 1320000, 520.0, 3110.8, "업무", "일반상업", "2008", "일반"],
    ["2025-12-09", "7**", 390000, 165.3, 498.7, "제2종근린생활", "제3종일반주거", "1989", "일반"],
    ["2025-09-30", "1**", 255000, 132.2, 310.4, "제1종근린생활", "제2종일반주거", "2001", "일반"],
  ] as const;
  return base.map(([date, jibun, amount, landArea, buildingArea, use, zone, built, type]) => ({
    date, dong, jibun, amount, landArea, buildingArea, use, zone, built, floor: "", type,
  }));
}

// GET /api/deals?pnu=1168010100107370000&dong=역삼동
r.get("/", async (c) => {
  const pnu = c.req.query("pnu") || "";
  const dong = (c.req.query("dong") || "").trim().slice(0, 20);
  if (!/^\d{19}$/.test(pnu) || !dong) fail(400, "bad_query", "필지를 먼저 골라 주세요");
  await rateLimit(c, "deals", await sha256(clientIp(c)), 60, 10);
  const sgg = pnu.slice(0, 5);
  const bun = Number(pnu.slice(11, 15)), ji = Number(pnu.slice(15, 19));
  let deals: Deal[], failed = 0, demo = false;
  if (c.env.DATA_GO_KR_KEY) {
    ({ deals, failed } = await dealsForSgg(c.env, sgg));
  } else if (isDev(c.env)) {
    deals = demoDeals(dong);
    demo = true;
  } else {
    return c.json({ configured: false, items: [] });
  }
  const items = deals
    .filter((d) => d.dong === dong)
    .map((d) => ({ ...d, maybeThis: jibunMatches(d.jibun, bun, ji) }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 40);
  return c.json({ configured: true, demo, months: MONTHS, failedMonths: failed, items });
});

export default r;
