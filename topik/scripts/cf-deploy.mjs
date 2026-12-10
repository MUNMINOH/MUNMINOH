// 레벨업 코리안을 Cloudflare 에 배포합니다. 교적노트 scripts/cf-deploy.mjs 를 줄인 것.
// 필요한 환경 변수: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
// 하는 일 (여러 번 실행해도 안전): D1 levelup 없으면 아시아·태평양에 만들기 → 표 만들기·변경 → 화면·Worker 배포
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const DB = "levelup";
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
const toml = readFileSync("wrangler.toml", "utf8");
writeFileSync("wrangler.toml", toml.replace(/database_id = "[^"]*"/, `database_id = "${idOf(db)}"`));
try {
  w(["d1", "migrations", "apply", DB, "--remote"]);
  const url = w(["deploy"]).match(/https:\/\/[^\s]+\.workers\.dev/)?.[0];
  console.log("\n배포 완료" + (url ? `: ${url}` : ""));
} finally {
  writeFileSync("wrangler.toml", toml);
}
