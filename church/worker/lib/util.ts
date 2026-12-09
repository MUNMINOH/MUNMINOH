// 부동판(budongpan/worker/lib/util.ts)에서 가져온 공용 도구. 고칠 때 두 곳을 같이 봅니다.
import type { Context } from "hono";
import type { Role } from "../../shared/constants";

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_NAME: string;
  RRN_KEY?: string; // 주민등록번호 암호화 키 (시크릿)
};

export type User = { id: number; church_id: number; email: string; name: string; role: Role };
export type AppEnv = { Bindings: Env; Variables: { user: User | null } };
export type C = Context<AppEnv>;

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}
export const fail = (status: number, code: string, message?: string): never => {
  throw new HttpError(status, code, message);
};

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}

// PBKDF2-SHA256. Workers 의 WebCrypto 는 반복 횟수 100,000 까지 허용합니다.
export async function hashPassword(pw: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ?? randomToken(16);
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 }, key, 256);
  return { hash: hex(bits), salt };
}
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return `${word}${withFinal}(${withoutFinal})`;
  return word + (code % 28 ? withFinal : withoutFinal);
}
export function str(v: unknown, max: number, { required = false, name = "값" } = {}): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  if (required && !s) fail(400, "required", `${josa(name, "을", "를")} 입력해 주세요`);
  if (s.length > max) fail(400, "too_long", `${josa(name, "은", "는")} ${max}자까지 쓸 수 있어요`);
  return s;
}
export const idParam = (v: string) => (/^\d{1,12}$/.test(v) ? Number(v) : fail(404, "not_found", "찾을 수 없어요"));

export const clientIp = (c: C) => c.req.header("CF-Connecting-IP") || "local";

// 고정 창 횟수 제한. 넘으면 429.
export async function rateLimit(c: C, bucket: string, key: string, limit: number, windowMinutes: number) {
  const w = String(Math.floor(Date.now() / (windowMinutes * 60_000)) * windowMinutes);
  const row = await c.env.DB.prepare(
    "INSERT INTO rate_limits (bucket, key, window, n) VALUES (?, ?, ?, 1) ON CONFLICT(bucket, key, window) DO UPDATE SET n = n + 1 RETURNING n",
  )
    .bind(bucket, key, w)
    .first<{ n: number }>();
  if ((row?.n ?? 0) > limit) fail(429, "rate_limited", "잠시 후 다시 시도해 주세요");
}

export async function body<T = Record<string, unknown>>(c: C): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return fail(400, "bad_json", "요청 형식이 잘못됐어요");
  }
}

// 접속 기록 한 줄. 교적을 보고·고치고·내보낸 모든 일에 남깁니다.
export function auditStmt(c: C, u: User, action: string, target: string | number = "", note = "") {
  return c.env.DB.prepare("INSERT INTO audit_logs (church_id, actor_id, action, target, note, ip) VALUES (?, ?, ?, ?, ?, ?)").bind(
    u.church_id, u.id, action, String(target), note.slice(0, 500), clientIp(c),
  );
}
export const audit = (c: C, u: User, action: string, target: string | number = "", note = "") => auditStmt(c, u, action, target, note).run();
