import type { Context } from "hono";
import { normalizeSource } from "../../shared/source";

export type Env = {
  DB: D1Database;
  DOCS: R2Bucket;
  CHAT: DurableObjectNamespace; // 실시간 채팅방 (worker/chat.ts 의 ChatRoom)
  ASSETS: Fetcher;
  APP_NAME: string;
  LOUNGE_PUBLIC_READ?: string;
  JOBS_OPEN?: string;
  MARKET_OPEN?: string; // 1 이면 지도·매물·매물 내놓기·오픈 이벤트를 엽니다 (2단계)
  SITE_URL?: string;
  ANDROID_CERT_SHA256?: string; // 안드로이드 앱 서명 지문 (assetlinks.json)
  ANDROID_PACKAGE?: string;
  ANDROID_APP_URL?: string;
  PROMO_TODAY?: string; // 개발 모드에서만: 이벤트 기간 점검용 "오늘" 날짜
  DEV_MODE?: string;
  ADMIN_EMAILS?: string;
  VWORLD_KEY?: string;
  VWORLD_DOMAIN?: string;
  DATA_GO_KR_KEY?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  KAKAO_REST_KEY?: string;
  KAKAO_CLIENT_SECRET?: string;
  KAKAO_JS_KEY?: string; // 카카오맵 (JavaScript 키)
  KAKAO_AUTH_BASE?: string; // 개발 모드에서만: 가짜 카카오 서버 (e2e)
  KAKAO_API_BASE?: string;
  GOOGLE_CLIENT_ID?: string; // 구글 로그인 (OAuth 2.0 웹 클라이언트)
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_OAUTH_BASE?: string; // 개발 모드에서만: 가짜 구글 서버 (e2e)
};

export type User = {
  id: number;
  email: string;
  role: string;
  lounge_industry: string | null;
  lounge_years: string | null;
  lounge_verified_at: string | null;
  broker_verified_at: string | null;
  broker_office: string | null;
  broker_reg_no: string | null;
  broker_name: string | null;
  broker_phone: string | null;
  broker_address: string | null;
  recruiter_verified_at: string | null;
  recruiter_company: string | null;
  recruiter_biz_no: string | null;
  owner_verified_at: string | null;
  owner_property: string | null;
  early_bird_at: string | null;
  kakao_id: string | null;
  google_id: string | null;
  pw_salt: string;
  restricted_until: string | null;
};

export type AppEnv = { Bindings: Env; Variables: { user: User | null } };
export type C = Context<AppEnv>;

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string, public extra?: Record<string, unknown>) {
    super(message ?? code);
  }
}

export const fail = (status: number, code: string, message?: string): never => {
  throw new HttpError(status, code, message);
};

export function isDev(env: Env) {
  return env.DEV_MODE === "1";
}

const enc = new TextEncoder();

export function hex(buf: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}

export function randomCode(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1_000_000).padStart(6, "0");
}

// PBKDF2-SHA256. Workers 의 WebCrypto 는 반복 횟수 100,000 까지 허용합니다.
export async function hashPassword(pw: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ?? randomToken(16);
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return { hash: hex(bits), salt };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// 받침에 맞는 조사 고르기: josa("이메일", "을", "를") → "이메일을". 한글로 끝나지 않으면 "을(를)"처럼 둘 다 적어요
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return `${word}${withFinal}(${withoutFinal})`;
  return word + (code % 28 ? withFinal : withoutFinal);
}

// 입력 다듬기
export function str(v: unknown, max: number, { required = false, name = "값" } = {}): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  if (required && !s) fail(400, "required", `${josa(name, "을", "를")} 입력해 주세요`);
  if (s.length > max) fail(400, "too_long", `${josa(name, "은", "는")} ${max}자까지 쓸 수 있어요`);
  return s;
}

export function int(v: unknown, { min = -Infinity, max = Infinity, required = false, name = "값" } = {}): number | null {
  if (v === "" || v == null) {
    if (required) fail(400, "required", `${josa(name, "을", "를")} 입력해 주세요`);
    return null;
  }
  const n = Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n)) fail(400, "bad_number", `${josa(name, "은", "는")} 숫자로 입력해 주세요`);
  if (n < min || n > max) fail(400, "out_of_range", `${josa(name, "이", "가")} 범위를 벗어났어요`);
  return n;
}

export function oneOf<T extends string>(v: unknown, list: readonly { id: T }[] | readonly T[], name = "값"): T {
  const ids = (list as readonly (T | { id: T })[]).map((x) => (typeof x === "string" ? x : x.id));
  if (typeof v !== "string" || !ids.includes(v as T)) fail(400, "bad_choice", `${josa(name, "을", "를")} 골라 주세요`);
  return v as T;
}

export function clientIp(c: C): string {
  return c.req.header("CF-Connecting-IP") || c.req.header("X-Forwarded-For")?.split(",")[0].trim() || "local";
}

// 고정 창 횟수 제한. 넘으면 429.
export async function rateLimit(c: C, bucket: string, key: string, limit: number, windowMinutes: number) {
  const now = Date.now();
  const w = String(Math.floor(now / (windowMinutes * 60_000)) * windowMinutes); // 창 시작 시각 (epoch 분)
  const row = await c.env.DB.prepare(
    "INSERT INTO rate_limits (bucket, key, window, n) VALUES (?, ?, ?, 1) ON CONFLICT(bucket, key, window) DO UPDATE SET n = n + 1 RETURNING n",
  )
    .bind(bucket, key, w)
    .first<{ n: number }>();
  if ((row?.n ?? 0) > limit) fail(429, "rate_limited", "잠시 후 다시 시도해 주세요");
}

export async function audit(c: C, action: string, target: string, note = "") {
  await c.env.DB.prepare("INSERT INTO audit_log (actor_id, action, target, note) VALUES (?, ?, ?, ?)")
    .bind(c.get("user")?.id ?? null, action, target, note)
    .run();
}

export async function body<T = Record<string, unknown>>(c: C): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return fail(400, "bad_json", "요청 형식이 잘못됐어요");
  }
}

// 가입 경로 숫자 하나 올리기 (회원과 연결하지 않음). 실패해도 가입은 그대로 진행해요.
export async function recordSignupSource(c: C, raw: unknown) {
  try {
    const { source, campaign } = normalizeSource(raw);
    await c.env.DB.prepare(
      `INSERT INTO signup_sources (day, source, campaign, n) VALUES (date('now', '+9 hours'), ?, ?, 1)
       ON CONFLICT (day, source, campaign) DO UPDATE SET n = n + 1`,
    )
      .bind(source, campaign)
      .run();
  } catch (e) {
    console.error("signup source", e);
  }
}
