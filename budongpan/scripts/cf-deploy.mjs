// 부동판을 Cloudflare 에 배포합니다 (GitHub Actions '부동판 배포'가 실행).
// 필요한 환경 변수: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
// 있으면 Worker 시크릿으로 넣는 것: ADMIN_EMAILS, VWORLD_KEY, VWORLD_DOMAIN, DATA_GO_KR_KEY, RESEND_API_KEY, MAIL_FROM
//
// 하는 일 (여러 번 실행해도 안전):
//   1. D1 데이터베이스 budongpan 이 없으면 만들고, wrangler.toml 의 database_id 를 채움 (이 실행 안에서만)
//   2. R2 버킷 budongpan-verify-docs 가 없으면 만듦
//   3. DB 표 만들기·변경 (migrations)
//   4. 화면 빌드본과 Worker 배포
//   5. 시크릿 넣기 (값이 있는 것만)
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const WRANGLER = process.env.WRANGLER_BIN || "npx";
const PRE = process.env.WRANGLER_BIN ? [] : ["wrangler"];
const DB = "budongpan";
const BUCKET = "budongpan-verify-docs";
const SECRETS = ["ADMIN_EMAILS", "VWORLD_KEY", "VWORLD_DOMAIN", "DATA_GO_KR_KEY", "RESEND_API_KEY", "MAIL_FROM"];

function w(args, { quiet = false } = {}) {
  console.log("$ wrangler " + args.join(" "));
  const out = execFileSync(WRANGLER, [...PRE, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CI: "1" } });
  if (!quiet) process.stdout.write(out);
  return out;
}
const jsonOf = (s) => JSON.parse(s.slice(Math.min(...["[", "{"].map((c) => (s.indexOf(c) < 0 ? Infinity : s.indexOf(c))))));

for (const k of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]) {
  if (!process.env[k]) {
    console.error(`${k} 가 없어요. GitHub 저장소 Settings → Secrets and variables → Actions 에 넣어 주세요.`);
    process.exit(1);
  }
}

const toml = readFileSync("wrangler.toml", "utf8");
if (/^\s*DEV_MODE\s*=/m.test(toml)) {
  console.error("wrangler.toml 에 DEV_MODE 가 있어요. 운영 배포에는 넣으면 안 돼요.");
  process.exit(1);
}

// 1. D1
let db = jsonOf(w(["d1", "list", "--json"], { quiet: true })).find((d) => d.name === DB);
if (!db) {
  w(["d1", "create", DB]);
  db = jsonOf(w(["d1", "list", "--json"], { quiet: true })).find((d) => d.name === DB);
}
const dbId = db?.uuid || db?.database_id || db?.id;
if (!dbId) throw new Error("D1 데이터베이스 id 를 찾지 못했어요");
writeFileSync("wrangler.toml", toml.replace(/database_id = "[^"]*"/, `database_id = "${dbId}"`));
console.log("D1:", DB, dbId);

// 2. R2
const buckets = w(["r2", "bucket", "list"], { quiet: true });
if (!new RegExp(`(^|\\s)name:\\s*${BUCKET}\\s*$`, "m").test(buckets) && !buckets.includes(`"${BUCKET}"`)) {
  w(["r2", "bucket", "create", BUCKET]);
} else console.log("R2:", BUCKET, "있음");

// 3~4.
w(["d1", "migrations", "apply", DB, "--remote"]);
const dep = w(["deploy"]);
const url = dep.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0];

// 5. 시크릿 (값이 있는 것만, 파일은 바로 지움)
const vals = Object.fromEntries(SECRETS.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
if (Object.keys(vals).length) {
  const dir = mkdtempSync(join(tmpdir(), "bp-"));
  const f = join(dir, "secrets.json");
  writeFileSync(f, JSON.stringify(vals), { mode: 0o600 });
  try {
    w(["secret", "bulk", f]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const missing = SECRETS.filter((k) => !process.env[k] && k !== "MAIL_FROM");
console.log("\n배포 완료" + (url ? `: ${url}` : ""));
console.log("넣은 시크릿:", Object.keys(vals).join(", ") || "(없음)");
if (missing.length) console.log("아직 없는 시크릿 (넣으면 그 기능이 켜짐):", missing.join(", "));
