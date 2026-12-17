// Worker 입구: 화면 파일은 그대로 내주고, /api/* 와 매일 크론은 Durable Object(Store) 하나로 보낸다.
// 데이터는 Store 안의 SQLite 에 있다(D1 대신. 같은 SQL, 요청을 하나씩 처리해 쓰기가 서로 덮이지 않음).
import { DurableObject } from "cloudflare:workers";
import { handle, daily, type Env } from "./index.ts";

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'member', created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sessions_uid ON sessions (uid)",
  "CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, uid TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS push_subs_uid ON push_subs (uid)",
  "CREATE TABLE IF NOT EXISTS app_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL)",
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
  async daily(races: Record<string, unknown>[]) { await daily(this.env2(), races); }
}

const store = (env: Outer) => env.STORE.get(env.STORE.idFromName("main"));

export default {
  async fetch(req: Request, env: Outer) {
    if (!new URL(req.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    return store(env).fetch(req);
  },
  async scheduled(_c: ScheduledController, env: Outer, ctx: ExecutionContext) {
    const r = await env.ASSETS.fetch(new Request("https://assets.local/races.json"));
    const races = r.ok ? (((await r.json()) as { races?: Record<string, unknown>[] }).races || []) : [];
    ctx.waitUntil(store(env).daily(races));
  },
};
