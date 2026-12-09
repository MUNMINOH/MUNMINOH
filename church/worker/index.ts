import { Hono } from "hono";
import { csrf, session } from "./lib/auth";
import { type AppEnv, type Env, HttpError } from "./lib/util";
import audit from "./routes/audit";
import auth from "./routes/auth";
import groups from "./routes/groups";
import imports from "./routes/import";
import members from "./routes/members";
import offerings from "./routes/offerings";
import receipts from "./routes/receipts";
import users from "./routes/users";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Frame-Options", "DENY");
  c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
});
app.use("*", csrf);
app.use("*", session);

app.get("/health", (c) => c.json({ ok: true }));
app.route("/auth", auth);
app.route("/users", users);
app.route("/groups", groups);
app.route("/members", members);
app.route("/import", imports);
app.route("/audit", audit);
app.route("/offerings", offerings);
app.route("/receipts", receipts);

app.notFound((c) => c.json({ error: "not_found", message: "찾을 수 없어요" }, 404));
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status as 400);
  console.error(err);
  return c.json({ error: "server_error", message: "문제가 생겼어요. 잠시 후 다시 시도해 주세요" }, 500);
});

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return app.fetch(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  // 매일 한 번: 끝난 세션과 지난 요청 제한 기록 지우기
  async scheduled(_e, env) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now') OR last_seen < datetime('now', '-1 day')"),
      env.DB.prepare("DELETE FROM rate_limits WHERE CAST(window AS INTEGER) < ?").bind(Math.floor(Date.now() / 60_000) - 1440),
    ]);
  },
} satisfies ExportedHandler<Env>;
