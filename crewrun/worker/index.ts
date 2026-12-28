// GSC 앱 서버: 카카오 로그인, 앱 데이터(문서 경로 → JSON) 읽기·쓰기, 휴대폰 푸시.
// 화면(public/index.html)은 Claude 앱 DB 와 같은 모양(doc/collection, set/update)으로 이 API 를 쓴다.
// 읽기·쓰기 규칙은 예전 Claude 앱 DB 규칙과 같다: 운영진은 다, 크루원은 자기 members/priv/flash 만 쓴다.
import CR from "../public/logic.js";
import { makeVapidKeys, sendPush, validEndpoint, type PushMessage } from "./push.ts";

// D1 과 같은 모양의 SQL 연결(실제로는 Durable Object 안의 SQLite, main.ts 의 sqlDb)
type Stmt = { bind(...a: unknown[]): Stmt; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type Env = {
  DB: { prepare(q: string): Stmt };
  KAKAO_REST_KEY?: string;
  KAKAO_CLIENT_SECRET?: string;
  DEV_MODE?: string;
};
type User = { uid: string; name: string; role: "owner" | "admin" | "member" };
type Doc = Record<string, unknown>;

const COLS = ["crew", "runs", "flash", "members", "priv", "roster", "att", "dues", "settle", "audit", "races"];
const PATH = /^([a-z]+)\/([A-Za-z0-9_.-]{1,100})$/;
const OPEN_TO_ALL = new Set(["crew", "runs", "flash", "races"]); // 가입 승인 전에도 보이는 것(첫 런 고르기)
const SESSION_DAYS = 180;
const MAX_BODY = 256 * 1024;
const KST = 9 * 3600e3;

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const err = (status: number, error: string) => json({ error }, status);
const isObj = (v: unknown): v is Doc => !!v && typeof v === "object" && !Array.isArray(v);
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const isDev = (env: Env) => env.DEV_MODE === "1";

// update: 객체는 안쪽까지 합치고, 배열·값은 바꾸고, null 은 지운다(Claude 앱 DB 의 update 와 같은 동작).
export function merge(base: unknown, patch: Doc): Doc {
  const out: Doc = isObj(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (BAD_KEYS.has(k)) continue;
    if (v === null) delete out[k];
    else if (isObj(v)) out[k] = merge(out[k], v);
    else out[k] = v;
  }
  return out;
}

const sha256 = async (s: string) => {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
};
const randHex = (n = 32) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
const cookie = (req: Request, name: string) => {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
};
const setCookie = (name: string, value: string, maxAge: number) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function currentUser(req: Request, env: Env): Promise<User | null> {
  const t = cookie(req, "gsc_s");
  if (!t) return null;
  return env.DB.prepare("SELECT u.uid, u.name, u.role FROM sessions s JOIN users u ON u.uid = s.uid WHERE s.hash = ? AND s.expires > ?")
    .bind(await sha256(t), Date.now())
    .first<User>();
}

// 첫 로그인 사람이 크루장이 된다. shortcut: 배포 직후 대표가 먼저 로그인해야 함, 사람이 늘면 크루장 지정 시크릿으로 바꿀 것
async function login(env: Env, uid: string, name: string) {
  await env.DB.prepare(
    "INSERT INTO users (uid, name, role, created_at) VALUES (?1, ?2, CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'owner') THEN 'member' ELSE 'owner' END, ?3) ON CONFLICT(uid) DO UPDATE SET name = excluded.name",
  )
    .bind(uid, name.slice(0, 40), Date.now())
    .run();
  const token = randHex();
  await env.DB.prepare("INSERT INTO sessions (hash, uid, expires) VALUES (?, ?, ?)").bind(await sha256(token), uid, Date.now() + SESSION_DAYS * 864e5).run();
  return setCookie("gsc_s", token, SESSION_DAYS * 86400);
}

const redirect = (to: string, cookies: string[] = []) => {
  const h = new Headers({ location: to });
  cookies.forEach((c) => h.append("set-cookie", c));
  return new Response(null, { status: 302, headers: h });
};

async function kakaoStart(req: Request, env: Env) {
  if (!env.KAKAO_REST_KEY) return err(503, "카카오 로그인이 아직 설정되지 않았어요.");
  const origin = new URL(req.url).origin;
  const state = randHex(16);
  const u = new URL("https://kauth.kakao.com/oauth/authorize");
  u.searchParams.set("client_id", env.KAKAO_REST_KEY);
  u.searchParams.set("redirect_uri", origin + "/api/auth/kakao/callback");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", state);
  return redirect(u.toString(), [setCookie("gsc_st", state, 600)]);
}

async function kakaoCallback(req: Request, env: Env) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== cookie(req, "gsc_st") || !env.KAKAO_REST_KEY) return redirect("/?login=fail");
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: env.KAKAO_REST_KEY, redirect_uri: url.origin + "/api/auth/kakao/callback", code });
  if (env.KAKAO_CLIENT_SECRET) form.set("client_secret", env.KAKAO_CLIENT_SECRET);
  const tr = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body: form });
  const tok = (await tr.json().catch(() => ({}))) as { access_token?: string };
  if (!tr.ok || !tok.access_token) return redirect("/?login=fail");
  const mr = await fetch("https://kapi.kakao.com/v2/user/me", { headers: { authorization: "Bearer " + tok.access_token } });
  const me = (await mr.json().catch(() => ({}))) as { id?: number; kakao_account?: { profile?: { nickname?: string } }; properties?: { nickname?: string } };
  if (!mr.ok || !me.id) return redirect("/?login=fail");
  const name = me.kakao_account?.profile?.nickname || me.properties?.nickname || "";
  return redirect("/", [await login(env, "k" + me.id, name), setCookie("gsc_st", "", 0)]);
}

// ---------- 데이터 ----------
type Row = { path: string; data: string };
const allDocs = async (env: Env) => {
  const { results } = await env.DB.prepare("SELECT path, data FROM docs").all<Row>();
  return new Map(results.map((r) => [r.path, JSON.parse(r.data) as Doc]));
};
const isAdmin = (u: User) => u.role === "owner" || u.role === "admin";

// 승인된 크루원(또는 운영진)인지: 예전 앱과 같이 roster 에 없으면 '가입 자동 승인' 설정을 따른다.
export function approvedUid(uid: string, docs: Map<string, Doc>, admins?: Set<string>) {
  if (admins?.has(uid)) return true;
  if (!docs.has("members/" + uid)) return false;
  const rules = (docs.get("crew/main")?.rules || {}) as Doc;
  const st = ((docs.get("roster/main") || {})[uid] as Doc | undefined)?.st ?? (rules.autoApprove === false ? "pending" : "active");
  return st === "active" || st === "rest";
}
const approved = (u: User, docs: Map<string, Doc>) => isAdmin(u) || approvedUid(u.uid, docs);
export { canRead, canWrite };

function canRead(u: User, path: string, ok: boolean) {
  const [col, id] = path.split("/");
  if (col === "audit") return isAdmin(u);
  if (col === "priv") return isAdmin(u) || id === u.uid;
  if (col === "members" && id === u.uid) return true;
  return ok || OPEN_TO_ALL.has(col);
}
function canWrite(u: User, path: string) {
  if (isAdmin(u)) return true;
  const [col, id] = path.split("/");
  return ["members", "priv", "flash"].includes(col) && id === u.uid;
}

// 크루원이 쓰는 문서(members·priv·flash)의 모양을 서버에서 확인한다.
// 화면이 이 값을 HTML 에 넣으므로 꺾쇠·따옴표를 막고(저장형 XSS), 날짜·숫자 칸이 깨져 화면이 멈추지 않게 한다.
const SAFE_KEY = /^[\w.:-]{1,120}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^\d{2}:\d{2}$/;
const num = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v));
function unsafeText(v: unknown, depth = 0): string | null {
  if (depth > 6) return "내용이 너무 깊어요.";
  if (typeof v === "string") return /[<>"'`]/.test(v) || v.length > 2000 ? "꺾쇠·따옴표는 쓸 수 없어요." : null;
  if (Array.isArray(v)) { for (const x of v) { const e = unsafeText(x, depth + 1); if (e) return e; } return null; }
  if (isObj(v)) { for (const [k, x] of Object.entries(v)) { if (!SAFE_KEY.test(k)) return "잘못된 항목 이름이에요."; const e = unsafeText(x, depth + 1); if (e) return e; } }
  return null;
}
// 새 기록의 저장 시각은 휴대폰 값을 믿지 않고 서버 시각으로 덮는다
export function stampRecs(next: Doc, old: Doc | null, now: number) {
  if (!Array.isArray(next.recs)) return;
  const had = new Set(((old?.recs as Doc[]) || []).filter(isObj).map((r) => r.id));
  for (const r of next.recs as Doc[]) if (isObj(r) && !had.has(r.id)) r.at = now;
}
export function checkMemberDoc(col: string, next: Doc, old: Doc | null, canFlash: boolean, flashApproval: boolean, uid = "", now = Date.now()): string | null {
  const bad = unsafeText(next);
  if (bad) return bad;
  if (col === "members") {
    const recs = next.recs;
    if (recs !== undefined && (!Array.isArray(recs) || recs.length > 300 || recs.some((r) => !isObj(r) || typeof r.d !== "string" || !DATE.test(r.d) || !num(r.km) || !num(r.sec) || (r.at !== undefined && !num(r.at))))) return "기록 형식이 올바르지 않아요.";
    for (const k of ["votes", "fav", "chk", "notif", "cheer"]) if (next[k] !== undefined && !isObj(next[k])) return "형식이 올바르지 않아요.";
    if (isObj(next.cheer) && Object.keys(next.cheer).length > 2000) return "응원이 너무 많아요.";
    if (next.team !== undefined && !["", "gwanak", "songpa"].includes(next.team as string)) return "팀이 올바르지 않아요.";
    // 기록: 이미 남긴 기록의 날짜·거리·시간·저장 시각은 못 바꾼다. 새 기록의 저장 시각은 서버가 찍는다(stampRecs, 랭킹의 '7일 안에 남긴 기록' 규칙이 이 값을 쓴다).
    if (Array.isArray(recs)) {
      const before = new Map((((old?.recs as Doc[]) || []).filter(isObj)).map((r) => [r.id, r]));
      const ids = new Set<unknown>(), day: Record<string, number> = {}, tomorrow = new Date(now + KST + 864e5).toISOString().slice(0, 10);
      for (const r of recs as Doc[]) {
        if (typeof r.id !== "string" || ids.has(r.id)) return "기록 형식이 올바르지 않아요.";
        ids.add(r.id); day[r.d as string] = (day[r.d as string] || 0) + Number(r.km);
        const o = before.get(r.id);
        if (o && ["d", "km", "sec", "at"].some((k) => o[k] !== r[k])) return "기록은 남긴 뒤 고칠 수 없어요. 지우고 다시 남겨 주세요.";
        if (!o && (r.d as string) > tomorrow) return "앞으로의 날짜로는 기록을 남길 수 없어요.";
        if (!o && day[r.d as string] > 100) return "하루 100km 를 넘길 수 없어요.";
      }
    }
    // 대항전 팀: 지난달·이번 달 값은 못 바꾼다. 처음 고르고 1~7일일 때만 이번 달을 새로 넣을 수 있다.
    if (next.teamHist !== undefined || old?.teamHist !== undefined) { // 통째로 지우는 것(null·set)도 검사
      const h = next.teamHist ?? {}, oh = ((old?.teamHist || {}) as Doc), kst = new Date(now + KST).toISOString(), cur = kst.slice(0, 7);
      if (!isObj(h) || Object.keys(h).length > 60 || Object.entries(h).some(([k, v]) => !/^\d{4}-\d{2}$/.test(k) || !["gwanak", "songpa"].includes(v as string))) return "팀이 올바르지 않아요.";
      const firstNow = !Object.keys(oh).some((k) => k <= cur) && Number(kst.slice(8, 10)) <= 7;
      for (const k of new Set([...Object.keys(h), ...Object.keys(oh)])) if (k <= cur && h[k] !== oh[k] && !(k === cur && firstNow && !oh[k])) return "팀은 다음 달부터 바꿀 수 있어요.";
    }
  }
  if (col === "flash") {
    if (!canFlash) return "번개런은 정회원부터 열 수 있어요.";
    const runs = next.runs;
    if (!Array.isArray(runs) || runs.length > 30) return "번개런 형식이 올바르지 않아요.";
    const before = new Map(((old?.runs as Doc[]) || []).map((r) => [r.id, r.status]));
    for (const r of runs) {
      if (!isObj(r) || typeof r.date !== "string" || !DATE.test(r.date) || typeof r.start !== "string" || !HM.test(r.start)) return "날짜·시각 형식이 올바르지 않아요.";
      if (!["km", "cap", "durMin", "pace", "createdAt"].every((k) => num(r[k]))) return "숫자 칸 형식이 올바르지 않아요.";
      if (!["pending", "open", "canceled"].includes(String(r.status))) return "상태가 올바르지 않아요.";
      // 알림 제목·보낸 사람이 여기서 나오므로 종류·주인·id 를 서버가 확인한다(정기런·모임·남의 이름 흉내 방지)
      if (r.type !== "flash" || r.host !== uid || typeof r.id !== "string" || !/^f[a-z0-9]{1,16}$/.test(r.id) || r.confirmedAt) return "번개런 형식이 올바르지 않아요.";
      if (["title", "place", "placeDetail", "course", "meet", "cancelReason"].some((k) => r[k] !== undefined && (typeof r[k] !== "string" || (r[k] as string).length > 80))) return "글자가 너무 길어요.";
      if (flashApproval && r.status === "open" && before.get(r.id) !== "open") return "운영진 승인 뒤 공개돼요.";
    }
  }
  return null;
}

async function sync(u: User, env: Env) {
  const docs = await allDocs(env);
  const ok = approved(u, docs);
  const out = [...docs].filter(([p]) => canRead(u, p, ok)).map(([path, data]) => ({ path, data: !ok && path === "crew/main" ? { ...data, fee: { amount: (data.fee as Doc | undefined)?.amount ?? 0 }, emergency: "" } : data }));
  const { results } = await env.DB.prepare("SELECT uid, role FROM users WHERE role != 'member'").all<{ uid: string; role: string }>();
  return json({ docs: out, roles: Object.fromEntries(results.map((r) => [r.uid, r.role])) });
}

async function writeDoc(req: Request, u: User, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  const b = (await req.json().catch(() => null)) as { path?: unknown; op?: unknown; data?: unknown } | null;
  if (!b || typeof b.path !== "string" || !isObj(b.data) || (b.op !== "set" && b.op !== "update")) return err(400, "잘못된 요청이에요.");
  const m = b.path.match(PATH);
  if (!m || !COLS.includes(m[1])) return err(400, "없는 자리예요.");
  if (!canWrite(u, b.path)) return err(403, "이 내용은 운영진만 바꿀 수 있어요.");
  const prev = await env.DB.prepare("SELECT data FROM docs WHERE path = ?").bind(b.path).first<{ data: string }>();
  const old = prev ? (JSON.parse(prev.data) as Doc) : null;
  if (b.op === "update" && !old) return err(404, "아직 없는 내용이라 고칠 수 없어요.");
  // 읽고-합치고-쓰기는 Durable Object 가 요청을 하나씩 처리해서 서로 덮지 않는다.
  const next = b.op === "set" ? merge({}, b.data) : merge(old, b.data);
  if (!isAdmin(u)) {
    const docs = await allDocs(env);
    const tier = ((docs.get("roster/main") || {})[u.uid] as Doc | undefined)?.tier;
    const rules = (docs.get("crew/main")?.rules || {}) as Doc;
    const e = checkMemberDoc(m[1], next, old, approved(u, docs) && (tier === "reg" || tier === "staff"), !!rules.flashApproval, u.uid, Date.now());
    if (e) return err(400, e);
  }
  if (m[1] === "members") stampRecs(next, old, Date.now());
  const text = JSON.stringify(next);
  if (text.length > MAX_BODY) return err(413, "내용이 너무 길어요.");
  await env.DB.prepare("INSERT INTO docs (path, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(path) DO UPDATE SET data = ?2, updated_at = ?3").bind(b.path, text, Date.now()).run();
  if (["runs", "flash", "members", "roster"].includes(m[1])) {
    const docs = await allDocs(env), admins = await adminSet(env);
    const list: Push[] = [];
    for (const x of eventPushes(b.path, old, next, docs, admins, u.uid, Date.now() + KST)) {
      // 같은 알림(열림·취소·변경)은 일정마다 한 번만: 열고 닫기를 반복해도 다시 안 간다
      if (x.key && !(await env.DB.prepare("INSERT OR IGNORE INTO push_log (key, at) VALUES (?, ?)").bind(x.key, Date.now()).run()).meta.changes) continue;
      list.push(x);
    }
    if (list.length) ctx.waitUntil(Promise.all(list.map((x) => pushTo(env, x.uids, (uid) => x.msg(uid), ORIGIN))));
  }
  return json({ ok: true });
}

async function setRole(req: Request, u: User, env: Env) {
  if (u.role !== "owner") return err(403, "크루장만 운영진을 정할 수 있어요.");
  const b = (await req.json().catch(() => null)) as { uid?: unknown; role?: unknown } | null;
  if (!b || typeof b.uid !== "string" || (b.role !== "admin" && b.role !== "member") || b.uid === u.uid) return err(400, "잘못된 요청이에요.");
  const r = await env.DB.prepare("UPDATE users SET role = ? WHERE uid = ? AND role != 'owner'").bind(b.role, b.uid).run();
  return r.meta.changes ? json({ ok: true }) : err(404, "그 회원을 찾지 못했어요.");
}

// ---------- 푸시 ----------
type Keys = { publicKey: string; privateJwk: JsonWebKey };
async function vapidKeys(env: Env): Promise<Keys> {
  const get = () => env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first<{ value: string }>();
  let row = await get();
  if (!row) {
    await env.DB.prepare("INSERT OR IGNORE INTO app_keys (name, value) VALUES ('vapid', ?)").bind(JSON.stringify(await makeVapidKeys())).run();
    row = await get();
  }
  return JSON.parse(row!.value) as Keys;
}

async function subscribe(req: Request, u: User, env: Env) {
  const b = (await req.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = validEndpoint(b?.endpoint);
  const p256dh = b?.keys?.p256dh, auth = b?.keys?.auth;
  if (!endpoint || typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) return err(400, "알림 등록 정보가 올바르지 않아요.");
  await env.DB.prepare("INSERT INTO push_subs (endpoint, uid, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(endpoint) DO UPDATE SET uid = ?2, p256dh = ?3, auth = ?4, fails = 0")
    .bind(endpoint, u.uid, p256dh, auth, Date.now())
    .run();
  return json({ ok: true });
}

async function pushTo(env: Env, uids: string[] | null, msg: (uid: string) => PushMessage | null, origin: string) {
  const { results } = await env.DB.prepare("SELECT endpoint, uid, p256dh, auth FROM push_subs WHERE fails < 5").all<{ endpoint: string; uid: string; p256dh: string; auth: string }>();
  const keys = await vapidKeys(env);
  await Promise.all(
    results
      .filter((s) => !uids || uids.includes(s.uid))
      .map(async (s) => {
        const m0 = msg(s.uid);
        if (!m0) return;
        const m = { ...m0, title: m0.title.slice(0, 60), body: m0.body.slice(0, 200) }; // 웹 푸시는 약 4KB 까지

        try {
          const r = await sendPush(s, m, keys, origin);
          if (r.gone) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(s.endpoint).run();
          else if (r.status >= 400 && r.status !== 413) await env.DB.prepare("UPDATE push_subs SET fails = fails + 1 WHERE endpoint = ?").bind(s.endpoint).run();
        } catch (e) {
          console.error("push", e);
          await env.DB.prepare("UPDATE push_subs SET fails = fails + 1 WHERE endpoint = ?").bind(s.endpoint).run();
        }
      }),
  );
}

const DAYS = "일월화수목금토";
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${DAYS[new Date(d + "T00:00Z").getUTCDay()]})`;
let ORIGIN = "https://gsc.alsdh1127.workers.dev"; // 요청이 들어오면 실제 주소로 바뀐다(크론은 이 값)

const adminSet = async (env: Env) => new Set((await env.DB.prepare("SELECT uid FROM users WHERE role != 'member'").all<{ uid: string }>()).results.map((r) => r.uid));

// ---------- 알림 계산(순수 함수: 테스트하기 쉽게 DB 를 모른다) ----------
type Push = { uids: string[]; msg: (uid: string) => PushMessage | null; key?: string };
type Kind = "reg" | "flash" | "meet";
const kindOf = (r: Doc): Kind => (r.type === "flash" ? "flash" : r.type === "meet" ? "meet" : "reg");
const KIND_NAME: Record<Kind, string> = { reg: "정기런", flash: "번개", meet: "모임" };
// 알림 설정: members/<uid>.notif = { reg, flash, meet, remind, race }. 없으면 받는다.
const wants = (m: Doc | undefined, k: string) => ((m?.notif || {}) as Doc)[k] !== false;
const memberIds = (docs: Map<string, Doc>, admins: Set<string>) =>
  [...docs.keys()].filter((p) => p.startsWith("members/")).map((p) => p.slice(8)).filter((u) => !(docs.get("members/" + u) as Doc).left && approvedUid(u, docs, admins));
const membersOf = (docs: Map<string, Doc>) => Object.fromEntries([...docs].filter(([p]) => p.startsWith("members/")).map(([p, d]) => [p.slice(8), d]));
const nameOf = (docs: Map<string, Doc>, uid: unknown) => String((docs.get("members/" + uid) as Doc | undefined)?.name || "크루원");
const hm = (t: number) => `${CR.pad(new Date(t).getUTCHours())}:${CR.pad(new Date(t).getUTCMinutes())}`;
const when = (r: Doc) => `${md(String(r.date))} ${r.start}`;
const runUrl = (r: Doc) => "/?run=" + encodeURIComponent(String(r.id));
// 그 일정에 응답한 사람(참석·대기·미정). 취소·불참은 뺀다.
const voters = (r: Doc, members: Record<string, Doc>) =>
  Object.entries(members).filter(([, m]) => !m.left).filter(([, m]) => { const v = ((m.votes || {}) as Doc)[String(r.id)] as Doc | undefined; return v && (v.s === "going" || v.s === "maybe"); }).map(([u]) => u);
const runsIn = (path: string, d: Doc | null): Doc[] => {
  if (!d) return [];
  // createdAt·closedAt 은 실제 시각이라 서버의 한국 벽시계(UTC+9 값)에 맞춘다
  const kst = (r: Doc): Doc => ({ ...r, createdAt: Number(r.createdAt) ? Number(r.createdAt) + KST : r.createdAt, closedAt: Number(r.closedAt) ? Number(r.closedAt) + KST : r.closedAt });
  if (path.startsWith("runs/")) return [kst({ ...d, id: path.slice(5) })];
  return ((d.runs as Doc[]) || []).filter(isObj).map(kst);
};
export const allEvents = (docs: Map<string, Doc>): Doc[] =>
  [...docs].flatMap(([p, d]) => (p.startsWith("runs/") || p.startsWith("flash/") ? runsIn(p, d) : []));

// 문서 하나가 바뀔 때 보낼 알림: 열림·변경·취소·조 확정·번개 승인 요청·대기 승격·가입 승인 요청/완료
export function eventPushes(path: string, old: Doc | null, next: Doc, docs: Map<string, Doc>, admins: Set<string>, actor: string, nowKst: number): Push[] {
  const out: Push[] = [];
  const crew = (docs.get("crew/main") || {}) as Doc, rules = (crew.rules || {}) as Doc;
  const members = membersOf(docs);
  const col = path.split("/")[0];
  if (col === "runs" || col === "flash") {
    const before = new Map(runsIn(path, old).map((r) => [r.id, r]));
    let opened = 0;
    for (const r of runsIn(path, next)) {
      const o = before.get(r.id), k = kindOf(r), nm = KIND_NAME[k];
      const tag = "ev-" + String(r.id), url = runUrl(r);
      if (r.status === "open" && o?.status !== "open") {
        if (k === "flash" && opened++) continue; // 한 번 저장에 번개 알림은 1건만
        const host = k === "flash" ? ` · ${nameOf(docs, r.host)}` : "";
        const body = [r.title, r.place, Number(r.km) ? `${Number(r.km)}km` : "", Number(r.pace) && k === "flash" ? CR.paceTxt(Number(r.pace)) : ""].filter(Boolean).join(" · ") + host;
        const title = k === "reg" ? `${when(r)} 정기런 투표가 열렸어요` : k === "flash" ? `⚡ 번개 ${when(r)}` : `모임 ${when(r)}`;
        // shortcut: 밤에 연 일정도 바로 알린다(조용 시간 없음), 불만이 나오면 아침 크론으로 미룰 것
        out.push({ key: "open:" + r.id, uids: memberIds(docs, admins).filter((u) => u !== actor && u !== r.host), msg: (u) => (wants(members[u], k) ? { title, body: body || "앱에서 참석을 눌러 주세요", url, tag } : null) });
      } else if (r.status === "pending" && o?.status !== "pending") {
        out.push({ key: "pend:" + r.id, uids: [...admins].filter((u) => u !== actor), msg: () => ({ title: "번개 승인 요청", body: `${nameOf(docs, r.host)} · ${when(r)} ${r.place || ""}`, url: "/?ops=runs", tag }) });
      } else if (o && r.status === "canceled" && o.status !== "canceled") {
        out.push({ key: "cancel:" + r.id, uids: voters(r, members).filter((u) => u !== actor), msg: () => ({ title: `${nm} 취소: ${when(r)}`, body: String(r.cancelReason || "운영진이 취소했어요"), url, tag }) });
      } else if (o && r.status === "open" && ["date", "start", "meet", "place"].some((f) => (o[f] || "") !== (r[f] || ""))) {
        out.push({ key: `chg:${r.id}:${r.date}${r.start}${r.meet || ""}${r.place || ""}`, uids: voters(r, members).filter((u) => u !== actor), msg: () => ({ title: `${nm} 변경: ${when(r)}`, body: [r.meet ? `${r.meet} 집결` : "", r.place].filter(Boolean).join(" · ") + " · 앱에서 확인해 주세요", url, tag }) });
      }
      if (r.confirmedAt && !o?.confirmedAt) {
        const ros = CR.roster(r, members, nowKst, rules).by as Record<string, { st: string; g: string | null }>;
        const label = (g: unknown) => String(((r.groups as Doc[]) || []).find((x) => x.id === g)?.label || "");
        out.push({ key: "conf:" + r.id, uids: Object.keys(ros).filter((u) => ros[u].st === "going" && !members[u]?.left), msg: (u) => ({ title: `${when(r)} 조 확정`, body: label(ros[u]?.g) ? `${label(ros[u].g)} 조예요` : "조를 아직 고르지 않았어요. 앱에서 골라 주세요", url, tag }) });
      }
    }
  }
  if (col === "members" && !old && !approvedUid(path.slice(8), docs, admins)) {
    const uid = path.slice(8);
    out.push({ uids: [...admins], msg: () => ({ title: "가입 승인 요청", body: `${nameOf(docs, uid)}님이 가입을 기다려요`, url: "/?ops=members", tag: "join-" + uid }) });
  }
  if (col === "members" && old) {
    // 응원(👏): 새로 누른 것만, 한 번 저장에 3건까지, 밤 23~7시는 조용히
    const was = (old.cheer || {}) as Doc, nw = (next.cheer || {}) as Doc, h = new Date(nowKst).getUTCHours();
    const okActor = approvedUid(actor, docs, admins) && !members[actor]?.left;
    const fresh = Object.keys(nw).filter((x) => nw[x] && !was[x]).map((k) => { const [owner, id] = k.split(":"), om = members[owner]; return { k, owner, om, rec: ((om?.recs as Doc[]) || []).find((r) => isObj(r) && r.id === id) }; })
      .filter((x) => x.rec && x.owner !== actor && !x.om.left).slice(0, 3);
    // 같은 사람이 같은 사람에게 보내는 응원 알림은 하루 1건
    if (okActor && h >= 7 && h < 23) for (const { owner, rec } of fresh) {
      out.push({ key: `cheer:${actor}:${owner}:${CR.ymd(nowKst)}`, uids: [owner], msg: (u) => (wants(members[u], "cheer") ? { title: `👏 ${nameOf(docs, actor)}님이 응원했어요`, body: `${md(String(rec.d))} ${Number(rec.km)}km 기록`, url: "/", tag: "cheer" } : null) });
    }
  }
  if (col === "members" || col === "runs" || col === "flash") {
    // 대기 승격: 누가 빠지거나 운영진이 정원을 늘려서 대기자가 참석으로 올라갔는지(이 문서만 이전 값으로 돌려 비교)
    const beforeDocs = new Map(docs);
    if (old) beforeDocs.set(path, old); else beforeDocs.delete(path);
    const beforeMembers = membersOf(beforeDocs), beforeEv = new Map(allEvents(beforeDocs).map((r) => [r.id, r]));
    for (const r of allEvents(docs)) {
      const rb = beforeEv.get(r.id);
      if (!rb || !Number(r.cap) || r.status !== "open" || !["open", "closed", "live"].includes(CR.phase(r, nowKst, rules))) continue;
      const a = CR.roster(rb, beforeMembers, nowKst, rules).by as Record<string, { st: string }>;
      const b = CR.roster(r, members, nowKst, rules).by as Record<string, { st: string }>;
      const up = Object.keys(b).filter((u) => u !== actor && !members[u]?.left && a[u]?.st === "wait" && b[u].st === "going");
      if (up.length) out.push({ uids: up, msg: () => ({ title: "자리가 났어요!", body: `${when(r)} ${KIND_NAME[kindOf(r)]} 대기에서 참석으로 확정됐어요`, url: runUrl(r), tag: "ev-" + String(r.id) }) });
    }
  }
  if (col === "roster") {
    const was = (old || {}) as Record<string, Doc>, now = next as Record<string, Doc>;
    const ok = Object.keys(now).filter((u) => isObj(now[u]) && now[u].st === "active" && (!was[u]?.st || was[u].st === "pending") && members[u] && !members[u].left);
    if (ok.length) out.push({ uids: ok, msg: () => ({ title: `${crew.name || "크루"} 가입이 승인됐어요`, body: "이번 주 런에 참석을 눌러 보세요", url: "/", tag: "join" }) });
  }
  return out;
}

// 매시간: 투표 마감 3시간 전(안 한 사람), 일정 2시간 전(참석자, 밤이면 전날 21:00). 23~7시는 보내지 않는다.
export function reminders(docs: Map<string, Doc>, nowKst: number, sent: Set<string>, admins = new Set<string>()): (Push & { key: string })[] {
  const h = new Date(nowKst).getUTCHours();
  if (h >= 23 || h < 7) return [];
  const crew = (docs.get("crew/main") || {}) as Doc, rules = (crew.rules || {}) as Doc;
  const members = membersOf(docs), ids = memberIds(docs, admins), out: (Push & { key: string })[] = [];
  const today = CR.ymd(nowKst);
  for (const r of allEvents(docs)) {
    if (r.status !== "open") continue;
    const k = kindOf(r), nm = KIND_NAME[k], t = CR.times(r, rules), url = runUrl(r), tag = "ev-" + String(r.id);
    const ros = CR.roster(r, members, nowKst, rules).by as Record<string, { st: string; g: string | null }>;
    const vk = `vote:${r.id}:${r.date}${r.start}${r.voteDL || ""}`, rk = `rem:${r.id}:${r.date}${r.start}`; // 일정이 바뀌면 다시 알린다
    if (!sent.has(vk) && CR.phase(r, nowKst, rules) === "open" && t.vote - nowKst <= 3 * 3600e3) {
      const un = ids.filter((u) => !((members[u]?.votes || {}) as Doc)[String(r.id)] && u !== r.host);
      out.push({ key: vk, uids: un, msg: (u) => (wants(members[u], k) ? { title: `${when(r)} ${nm} 투표 ${hm(t.vote)} 마감`, body: `${r.place || ""} · 참석·불참을 눌러 주세요`, url, tag } : null) });
    }
    let at = t.start - 2 * 3600e3;
    const ah = new Date(at).getUTCHours();
    if (ah >= 23 || ah < 7) { const d = new Date(t.start); d.setUTCDate(d.getUTCDate() - 1); d.setUTCHours(21, 0, 0, 0); at = d.getTime(); }
    if (!sent.has(rk) && nowKst >= at && nowKst - at < 3 * 3600e3 && nowKst < t.start - 30 * 60e3) {
      const label = (g: unknown) => String(((r.groups as Doc[]) || []).find((x) => x.id === g)?.label || "");
      const day = CR.ymd(t.start) === today ? "오늘" : "내일";
      out.push({ key: rk, uids: Object.keys(ros).filter((u) => ros[u].st === "going" && ids.includes(u)), msg: (u) => (wants(members[u], "remind") ? { title: `${day} ${r.start} ${nm}`, body: [r.meet ? `${r.meet} 집결` : "", r.place, label(ros[u]?.g) ? `${label(ros[u].g)} 조` : ""].filter(Boolean).join(" · "), url, tag } : null) });
    }
  }
  return out;
}

// 매일 아침: 관심·접수·단체 대회 알림(런 투표·일정 알림은 매시간 reminders)
export async function dailyMessages(docs: Map<string, Doc>, races: Doc[], nowKst: number, admins = new Set<string>()) {
  const today = CR.ymd(nowKst);
  const crew = (docs.get("crew/main") || {}) as Doc;
  const team = (crew.teamRaces || {}) as Doc;
  const xr = [...docs].filter(([p]) => p.startsWith("races/")).map(([, d]) => d);
  const byId = new Map(races.map((r) => [r.id, r]));
  xr.forEach((r) => (r.hidden ? byId.delete(r.id) : byId.set(r.id, r)));
  const all = [...byId.values()].filter((r) => typeof r.date === "string" && typeof r.name === "string");
  const out = new Map<string, PushMessage>();
  for (const [p, m] of docs) {
    const uid = p.slice(8);
    if (!p.startsWith("members/") || m.left || !approvedUid(uid, docs, admins) || !wants(m, "race")) continue;
    const fav = (m.fav || {}) as Doc;
    const lines: string[] = [];
    for (const r of all) {
      for (const a of CR.raceAlerts(r, fav[r.id as string], team[r.id as string], today)) {
        lines.push(a.k === "open" ? `${r.name} 접수 ${a.d ? `시작 D-${a.d}` : "오늘 시작"}` : a.k === "close" ? `${r.name} 접수 마감 ${a.d ? "D-" + a.d : "오늘"}` : `${r.name} ${a.d ? "D-" + a.d : "오늘 대회"}`);
      }
    }
    if (lines.length) out.set(uid, { title: lines.length === 1 ? lines[0] : `오늘 알림 ${lines.length}개`, body: lines.length === 1 ? "앱에서 확인해 주세요" : lines.slice(0, 3).join(" · "), url: "/", tag: "daily-" + today });
  }
  return out;
}

// 매시간 크론: 일정 알림(한 번만 보내도록 push_log 에 남김), 아침 8시에는 대회 알림과 정리
export async function hourly(env: Env, races: Doc[]) {
  const docs = await allDocs(env), admins = await adminSet(env), nowKst = Date.now() + KST;
  const sent = new Set((await env.DB.prepare("SELECT key FROM push_log").all<{ key: string }>()).results.map((r) => r.key));
  for (const x of reminders(docs, nowKst, sent, admins)) {
    await env.DB.prepare("INSERT OR IGNORE INTO push_log (key, at) VALUES (?, ?)").bind(x.key, Date.now()).run();
    await pushTo(env, x.uids, x.msg, ORIGIN);
  }
  if (new Date(nowKst).getUTCHours() !== 8) return;
  const msgs = await dailyMessages(docs, races, nowKst, admins);
  if (msgs.size) await pushTo(env, [...msgs.keys()], (u) => msgs.get(u) || null, ORIGIN);
  await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()).run();
  await env.DB.prepare("DELETE FROM push_log WHERE at < ?").bind(Date.now() - 60 * 864e5).run();
  await env.DB.prepare("DELETE FROM push_subs WHERE fails >= 5").run();
  // 운영진이 익명화한 탈퇴자(이름 '탈퇴 회원' + 명단 out)는 로그인 정보·알림 주소·세션도 지운다(처리방침 4번)
  const roster = (docs.get("roster/main") || {}) as Record<string, Doc>;
  for (const [uid, x] of Object.entries(roster)) {
    if (!isObj(x) || x.st !== "out" || (docs.get("members/" + uid) as Doc | undefined)?.name !== "탈퇴 회원") continue;
    for (const t of ["push_subs", "sessions", "users"]) await env.DB.prepare(`DELETE FROM ${t} WHERE uid = ?`).bind(uid).run();
  }
}

// /api/* 요청 하나를 처리한다(Durable Object 안에서 한 번에 하나씩 돈다)
export async function handle(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const url = new URL(req.url);
    ORIGIN = url.origin;
    const p = url.pathname;
    if (req.method === "POST" && req.headers.get("content-type")?.split(";")[0] !== "application/json") return err(415, "잘못된 요청이에요.");
    if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return err(413, "내용이 너무 길어요.");
    try {
      if (p === "/api/auth/kakao") return kakaoStart(req, env);
      if (p === "/api/auth/kakao/callback") return kakaoCallback(req, env);
      if (p === "/api/auth/dev" && isDev(env)) {
        const u = (url.searchParams.get("u") || "dev").replace(/[^a-z0-9]/gi, "").slice(0, 20) || "dev";
        return redirect("/", [await login(env, "d" + u, u)]);
      }
      const u = await currentUser(req, env);
      if (p === "/api/logout" && req.method === "POST") {
        const t = cookie(req, "gsc_s");
        if (t) await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await sha256(t)).run();
        const ep = String(((await req.json().catch(() => ({}))) as Doc).endpoint || "");
        if (u && ep) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ? AND uid = ?").bind(ep, u.uid).run(); // 이 기기 알림 주소도 지운다
        return json({ ok: true }, 200, { "set-cookie": setCookie("gsc_s", "", 0) });
      }
      if (p === "/api/me") {
        if (!u) return json({ login: true, kakao: !!env.KAKAO_REST_KEY, dev: isDev(env) }, 401);
        return json({ uid: u.uid, name: u.name, role: u.role, vapid: (await vapidKeys(env)).publicKey });
      }
      if (!u) return err(401, "로그인이 필요해요.");
      if (p === "/api/sync" && req.method === "GET") return sync(u, env);
      if (p === "/api/doc" && req.method === "POST") return writeDoc(req, u, env, ctx);
      if (p === "/api/role" && req.method === "POST") return setRole(req, u, env);
      if (p === "/api/push" && req.method === "POST") return subscribe(req, u, env);
      if (p === "/api/push/test" && req.method === "POST") {
        ctx.waitUntil(pushTo(env, [u.uid], () => ({ title: "GSC 알림이 켜졌어요", body: "정기런·번개·모임 소식과 대회 접수를 이렇게 알려 드려요.", url: "/" }), url.origin));
        return json({ ok: true });
      }
      return err(404, "없는 주소예요.");
    } catch (e) {
      console.error(e);
      return err(500, "서버에서 문제가 생겼어요. 잠시 뒤 다시 해 주세요.");
    }
}
