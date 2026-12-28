// Worker 입구: 화면 파일(public/, 빌드 때 static.gen.ts 로 들어옴)은 그대로 내주고, /api/* 와 매시간 크론은 Durable Object(Store) 하나로 보낸다.
// 데이터는 Store 안의 SQLite 에 있다(D1 대신. 같은 SQL, 요청을 하나씩 처리해 쓰기가 서로 덮이지 않음).
import { DurableObject } from "cloudflare:workers";
import { handle, hourly, type Env } from "./index.ts";
import { FILES } from "./static.gen.ts";

const bytes = new Map<string, Uint8Array>();
function serve(path: string) {
  // 안드로이드 앱(TWA)이 주소창 없이 열리려면 이 사이트가 앱을 인정하는 파일이 이 주소에 있어야 한다
  if (path === "/.well-known/assetlinks.json") path = "/assetlinks.json";
  const f = FILES[path === "/" ? "/index.html" : path];
  if (!f) return new Response("없는 주소예요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!bytes.has(path)) bytes.set(path, Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0)));
  // 화면·서비스 워커는 매번 새로 확인, 나머지는 5분 캐시(파일 이름에 버전이 없으므로 짧게)
  const fresh = f.type.startsWith("text/html") || path === "/sw.js";
  const h: Record<string, string> = { "content-type": f.type, "cache-control": fresh ? "no-cache" : "public, max-age=300" };
  if (path.endsWith(".apk")) h["content-disposition"] = 'attachment; filename="GSC.apk"';
  return new Response(bytes.get(path), { headers: h });
}
const racesJson = () => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(FILES["/races.json"]?.b64 || "e30="), (c) => c.charCodeAt(0)))) as { races?: Record<string, unknown>[] };

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'member', created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sessions_uid ON sessions (uid)",
  "CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, uid TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS push_subs_uid ON push_subs (uid)",
  "CREATE TABLE IF NOT EXISTS app_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS push_log (key TEXT PRIMARY KEY, at INTEGER NOT NULL)",
];

// D1 과 같은 모양(prepare/bind/first/all/run)으로 Durable Object 의 SQLite 를 감싼다
function sqlDb(sql: SqlStorage): Env["DB"] {
  return {
    prepare(q: string) {
      let args: unknown[] = [];
      const st = {
        bind(...a: unknown[]) { args = a; return st; },
        async first<T>() { return (sql.exec(q, ...args).toArray()[0] ?? null) as T | null; },
        async all<T>() { return { results: sql.exec(q, ...args).toArray() as T[] }; },
        async run() { const c = sql.exec(q, ...args); c.toArray(); return { meta: { changes: c.rowsWritten } }; },
      };
      return st;
    },
  };
}

type Outer = Omit<Env, "DB"> & { STORE: DurableObjectNamespace<Store> };

export class Store extends DurableObject<Outer> {
  constructor(ctx: DurableObjectState, env: Outer) {
    super(ctx, env);
    for (const q of SCHEMA) ctx.storage.sql.exec(q);
  }
  private env2(): Env { return { ...this.env, DB: sqlDb(this.ctx.storage.sql) } as Env; }
  async fetch(req: Request) { return handle(req, this.env2(), this.ctx); }
  async hourly(races: Record<string, unknown>[]) { await hourly(this.env2(), races); }
}

const store = (env: Outer) => env.STORE.get(env.STORE.idFromName("main"));

export default {
  async fetch(req: Request, env: Outer) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith("/api/")) return req.method === "GET" || req.method === "HEAD" ? serve(path) : new Response(null, { status: 405 });
    return store(env).fetch(req);
  },
  async scheduled(_c: ScheduledController, env: Outer, ctx: ExecutionContext) {
    ctx.waitUntil(store(env).hourly(racesJson().races || []));
  },
};
