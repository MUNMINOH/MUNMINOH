import { Hono } from "hono";
import { EMPLOYMENT_TYPES, INDUSTRIES, JOB_ROLES } from "../../shared/constants";
import { requireRecruiter, assertCanWrite } from "../lib/auth";
import { type AppEnv, type C, body, fail, oneOf, rateLimit, str } from "../lib/util";

const r = new Hono<AppEnv>();
const PAGE = 20;

const LIST_COLS = `id, company_name, industry, role, employment_type, title, location, salary, experience, deadline, status, created_at`;

r.get("/", async (c) => {
  const q = c.req.query();
  const where = ["status = 'open'", "(deadline IS NULL OR deadline >= date('now', '+9 hours'))"];
  const args: (string | number)[] = [];
  for (const [key, list, col] of [
    ["industry", INDUSTRIES, "industry"],
    ["role", JOB_ROLES, "role"],
    ["type", EMPLOYMENT_TYPES, "employment_type"],
  ] as const) {
    const vals = (q[key] || "").split(",").filter((v) => list.some((x) => x.id === v));
    if (vals.length) {
      where.push(`${col} IN (${vals.map(() => "?").join(",")})`);
      args.push(...vals);
    }
  }
  if (q.q) {
    const like = `%${q.q.slice(0, 40).replace(/[%_]/g, "")}%`;
    where.push("(title LIKE ? OR company_name LIKE ? OR location LIKE ?)");
    args.push(like, like, like);
  }
  const page = Math.max(1, Number(q.page) || 1);
  const { results } = await c.env.DB.prepare(
    `SELECT ${LIST_COLS} FROM jobs WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}`,
  )
    .bind(...args)
    .all();
  return c.json({ items: results.slice(0, PAGE), hasMore: results.length > PAGE, page });
});

r.get("/mine", async (c) => {
  const u = requireRecruiter(c);
  const { results } = await c.env.DB.prepare(`SELECT ${LIST_COLS}, views, apply_clicks FROM jobs WHERE company_id = ? ORDER BY id DESC`)
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

r.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const u = c.get("user");
  const j = await c.env.DB.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<Record<string, unknown> & { company_id: number; status: string }>();
  if (!j) fail(404, "not_found", "공고를 찾을 수 없어요");
  const mine = !!u && (u.id === j!.company_id || u.role === "admin");
  if (j!.status === "hidden" && !mine) fail(404, "not_found", "비공개된 공고예요");
  if (!mine) c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE jobs SET views = views + 1 WHERE id = ?").bind(id).run());
  const { company_id, views, apply_clicks, ...pub } = j!;
  return c.json({ item: mine ? j : pub, mine });
});

function readJob(b: Record<string, unknown>) {
  const applyUrl = str(b.apply_url, 300);
  const applyEmail = str(b.apply_email, 200).toLowerCase();
  if (!applyUrl && !applyEmail) fail(400, "apply_required", "지원받을 링크나 이메일 중 하나는 적어 주세요");
  if (applyUrl && !/^https:\/\/[^\s]+$/.test(applyUrl)) fail(400, "bad_url", "지원 링크는 https:// 로 시작해야 해요");
  if (applyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(applyEmail)) fail(400, "bad_email", "지원 이메일 형식이 맞지 않아요");
  const deadline = str(b.deadline, 10);
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) fail(400, "bad_date", "마감일은 2027-01-31 처럼 써 주세요");
  return {
    industry: oneOf(b.industry, INDUSTRIES, "업종"),
    role: oneOf(b.role, JOB_ROLES, "직무"),
    employment_type: oneOf(b.employment_type, EMPLOYMENT_TYPES, "고용 형태"),
    title: str(b.title, 80, { required: true, name: "공고 제목" }),
    location: str(b.location, 60),
    salary: str(b.salary, 60),
    experience: str(b.experience, 60),
    description: str(b.description, 8000, { required: true, name: "상세 내용" }),
    apply_url: applyUrl || null,
    apply_email: applyEmail || null,
    deadline: deadline || null,
  };
}

// 공고 등록: 사업자등록증명원을 확인한 구인 회사만 (직업안정법 시행령, 2023. 3. 28. 개정)
r.post("/", async (c) => {
  const u = requireRecruiter(c);
  assertCanWrite(u);
  await rateLimit(c, "job_create", String(u.id), 20, 60 * 24);
  const b = await body(c);
  if (b.confirmLawful !== true) fail(400, "confirm_required", "거짓 구인 광고가 아니고 차별 조건이 없는지 확인해 주세요");
  const j = readJob(b);
  const row = await c.env.DB.prepare(
    `INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience,
       description, apply_url, apply_email, deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(u.id, u.recruiter_company, j.industry, j.role, j.employment_type, j.title, j.location, j.salary, j.experience,
      j.description, j.apply_url, j.apply_email, j.deadline)
    .first<{ id: number }>();
  return c.json({ id: row!.id });
});

async function ownJob(c: C, id: number) {
  const u = requireRecruiter(c);
  const j = await c.env.DB.prepare("SELECT id, status FROM jobs WHERE id = ? AND company_id = ?").bind(id, u.id).first<{ status: string }>();
  if (!j) fail(404, "not_found", "우리 회사 공고가 아니에요");
  return j!;
}

r.put("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await ownJob(c, id);
  assertCanWrite(requireRecruiter(c));
  const j = readJob(await body(c));
  await c.env.DB.prepare(
    `UPDATE jobs SET industry=?, role=?, employment_type=?, title=?, location=?, salary=?, experience=?, description=?,
       apply_url=?, apply_email=?, deadline=?, updated_at=datetime('now') WHERE id = ?`,
  )
    .bind(j.industry, j.role, j.employment_type, j.title, j.location, j.salary, j.experience, j.description,
      j.apply_url, j.apply_email, j.deadline, id)
    .run();
  return c.json({ ok: true });
});

r.post("/:id/status", async (c) => {
  const id = Number(c.req.param("id"));
  const cur = await ownJob(c, id);
  if (cur.status === "hidden") fail(403, "hidden_by_report", "신고 확인 결과 비공개된 공고예요");
  const status = oneOf((await body(c)).status, ["open", "closed"] as const, "상태");
  await c.env.DB.prepare("UPDATE jobs SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id).run();
  return c.json({ ok: true });
});

// 지원 버튼 누른 횟수. 지원 자체는 회사 링크·메일로 바로 가고, 부동판은 관여하지 않습니다.
r.post("/:id/apply-click", async (c) => {
  await c.env.DB.prepare("UPDATE jobs SET apply_clicks = apply_clicks + 1 WHERE id = ? AND status = 'open'").bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

export default r;
