import type { Context, Next } from "hono";
import type { AppEnv } from "./util";

// 1단계(업계 익명 커뮤니티)에서는 지도·매물 API를 닫아 둡니다 (2026-12-08 대표 결정, 2단계에 MARKET_OPEN=1).
// 운영자는 신고·검수 대기 매물을 확인해야 해서 읽기(GET)만 통과해요. 운영자 매물 등록 금지는 listings.ts 에 그대로 있어요.
export const MARKET_API = ["/listings", "/parcel", "/deals", "/geocode"];

export async function marketGate(c: Context<AppEnv>, next: Next) {
  const adminRead = c.req.method === "GET" && c.get("user")?.role === "admin";
  if (c.env.MARKET_OPEN !== "1" && !adminRead) return c.json({ error: "market_closed", message: "지도·매물은 준비 중이에요" }, 404);
  await next();
}
