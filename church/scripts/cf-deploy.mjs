// 교적노트를 Cloudflare 에 배포합니다 (GitHub Actions '교적노트 배포'가 실행). 부동판 scripts/cf-deploy.mjs 를 줄인 것.
// 필요한 환경 변수: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
// 있으면 Worker 시크릿으로 넣음: RRN_KEY (저장소 시크릿 CHURCH_RRN_KEY, 대표가 직접 넣음. 한 번 정하면 바꾸지 않음)
// 하는 일 (여러 번 실행해도 안전): D1 gyojeok 없으면 아시아·태평양에 만들기 → 표 만들기·변경 → 화면·Worker 배포 → 시크릿
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DB = "gyojeok";
function w(args, { quiet = false } = {}) {
  console.log("$ wrangler " + args.join(" "));
  const out = execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CI: "1" } });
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

const findDb = () => jsonOf(w(["d1", "list", "--json"], { quiet: true })).find((d) => d.name === DB);
const idOf = (d) => d?.uuid || d?.database_id || d?.id;
let db = findDb();
if (!db) {
  w(["d1", "create", DB, "--location", "apac"]);
  db = findDb();
}
if (!idOf(db)) throw new Error("D1 데이터베이스 id 를 찾지 못했어요");
// wrangler.toml 의 database_id 는 이 실행 안에서만 채움 (저장소에는 0 으로 둠)
writeFileSync("wrangler.toml", readFileSync("wrangler.toml", "utf8").replace(/database_id = "[^"]*"/, `database_id = "${idOf(db)}"`));
console.log("D1:", DB, idOf(db));

w(["d1", "migrations", "apply", DB, "--remote"]);
const url = w(["deploy"]).match(/https:\/\/[^\s]+\.workers\.dev/)?.[0];

if (process.env.RRN_KEY) {
  const dir = mkdtempSync(join(tmpdir(), "gj-"));
  const f = join(dir, "secrets.json");
  writeFileSync(f, JSON.stringify({ RRN_KEY: process.env.RRN_KEY }), { mode: 0o600 });
  try {
    w(["secret", "bulk", f]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log("\n배포 완료" + (url ? `: ${url}` : ""));
console.log(process.env.RRN_KEY ? "주민등록번호 암호화 키: 넣음" : "주민등록번호 암호화 키 없음: 저장소 시크릿 CHURCH_RRN_KEY 를 넣고 다시 실행하면 주민번호 저장이 켜짐 (그 전엔 주민번호 저장만 안 됨)");
