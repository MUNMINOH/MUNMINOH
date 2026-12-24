// 주요 흐름을 실제 브라우저로 확인합니다. 먼저 `npm run dev` 로 서버(8787)를 띄우고 예시 데이터를 넣어 두세요.
//   node seed/make-seed.mjs && npm run db:seed && npm run e2e
// 스크린샷은 tests/output/ 에 남습니다.
import { createRequire } from "node:module";
// playwright 는 이 폴더에 설치하지 않고, 컴퓨터에 깔린 것을 씁니다 (없으면: npm i -D playwright && npx playwright install chromium)
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
// 업계 인증에 바로 쓰이는 부동산 회사 메일 도메인 (shared/realtyDomains.ts 에서 읽어요)
const REALTY_EMAIL_DOMAINS = [...(await import("node:fs")).readFileSync(new URL("../shared/realtyDomains.ts", import.meta.url), "utf8")
  .split("REALTY_EMAIL_DOMAINS")[1].split("];")[0].matchAll(/"([a-z0-9.-]+)"/g)].map((m) => m[1]);

const BASE = process.env.BASE_URL || "http://127.0.0.1:8787";
// e2e 는 실제 회사 메일 도메인으로 인증번호를 요청하고 글·계정을 만들어요. 로컬에서만 돌려요
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error(`e2e 는 로컬에서만 돌려요 (BASE_URL=${BASE})`);
const OUT = new URL("./output/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const PW = "test1234!";
const stamp = Date.now().toString(36);

let failures = 0;
const pages = [];
async function step(name, fn) {
  try {
    await fn();
    console.log("✓", name);
  } catch (e) {
    failures++;
    for (const [i, p] of pages.entries()) await p.screenshot({ path: `${OUT}fail-${failures}-${i}.png` }).catch(() => {});
    console.log("✗", name, "\n   ", String(e.message || e).split("\n")[0]);
  }
}

// 가짜 카카오 서버 (.dev.vars 의 KAKAO_AUTH_BASE·KAKAO_API_BASE 가 여기를 가리킴)
const kakaoId = Date.now();
const kakao = createServer((req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname === "/oauth/authorize") {
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "test-code");
    back.searchParams.set("state", u.searchParams.get("state"));
    res.writeHead(302, { Location: back.toString() }).end();
  } else if (u.pathname === "/oauth/token") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ access_token: "test-token" }));
  } else if (u.pathname === "/v2/user/me") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      id: kakaoId,
      kakao_account: { email: `kakao-${stamp}@example.com`, is_email_valid: true, is_email_verified: true, profile: { nickname: "카카오테스트" } },
    }));
  } else res.writeHead(404).end();
});
await new Promise((ok) => kakao.listen(8799, ok));
// 가짜 구글 서버 (.dev.vars 의 GOOGLE_OAUTH_BASE 가 여기를 가리킴)
const googleSub = "g" + Date.now();
const google = createServer((req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname === "/o/oauth2/v2/auth") {
    if (u.searchParams.get("scope") !== "openid email profile") return res.writeHead(400).end();
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "test-code");
    back.searchParams.set("state", u.searchParams.get("state"));
    res.writeHead(302, { Location: back.toString() }).end();
  } else if (u.pathname === "/token" && req.method === "POST") {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const f = new URLSearchParams(raw);
      if (f.get("client_secret") !== "test-google-secret" || f.get("code") !== "test-code") return res.writeHead(400).end("{}");
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ access_token: "g-token", id_token: "x" }));
    });
  } else if (u.pathname === "/v1/userinfo") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      sub: googleSub, email: `google-${stamp}@example.com`, email_verified: true, name: "구글테스트",
    }));
  } else res.writeHead(404).end();
});
await new Promise((ok) => google.listen(8798, ok));

const browser = await chromium.launch();
const errors = [];
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "ko-KR", ...opts });
  const page = await ctx.newPage();
  pages.push(page);
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/tile|Failed to load resource/.test(m.text()) && errors.push(`console: ${m.text()}`));
  return page;
}
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PW);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const shot = (page, name) => page.screenshot({ path: OUT + name + ".png", fullPage: false });

// 1. 첫 화면, 지도 (로그인 없이)
const guest = await newPage();
await step("첫 화면: 커뮤니티만(인기글·채팅·새 글·글 검색), 매물 칸과 광고 띠는 없다", async () => {
  await guest.goto(BASE);
  await guest.getByText("익명으로 솔직하게").waitFor();
  await guest.locator(".top-hot").getByText("지금 뜨는 이야기").waitFor();
  await guest.locator(".top-hot .hot-lead").waitFor(); // 1위 글은 크게
  await guest.getByText("최근 이야기").waitFor();
  await guest.locator(".home-cm .feed-card").first().waitFor();
  const seen = await guest.locator(".hl-t, .hr-t, .wh-t, .home-cm .fc-title").allInnerTexts();
  const twice = seen.filter((t, i) => seen.indexOf(t) !== i);
  if (twice.length) throw new Error("첫 화면에 같은 글이 두 번 나와요: " + twice.join(", "));
  await guest.locator(".home-cm .chat-panel .ch-online.on").waitFor(); // 넓은 화면은 오른쪽 채팅창에서 바로 대화
  if (await guest.locator(".home-cm .cs-room").count()) throw new Error("넓은 화면에 채팅방 목록이 같이 보여요");
  await guest.getByRole("search").getByRole("textbox").waitFor();
  await guest.locator(".ind-invite").getByText("감정평가").waitFor(); // 업계 라운지 입구는 한 줄 (방 이름만, 글 제목 없음)
  await guest.locator(".hero-roles").getByRole("link", { name: "건물주예요" }).waitFor();
  await guest.locator(".home-areas").getByRole("link", { name: "성수동" }).click(); // 동네 버튼은 그 동네 화면으로
  await guest.waitForURL((u) => decodeURIComponent(u.pathname) === "/lounge/area/성수동");
  await guest.goBack();
  // 커뮤니티를 먼저 키우는 동안 첫 화면에는 매물 칸·광고 띠가 없다 (지도는 메뉴로). 데이터가 다 그려진 뒤 센다
  await guest.locator(".top-hot .row-link, .top-hot li").first().waitFor();
  await guest.waitForTimeout(500);
  if (await guest.locator(".stay-card, .lcard, .promo-bar").count()) throw new Error("첫 화면에 매물 칸이나 광고 띠가 남아 있어요");
  // 광고 띠는 매물 내놓기 화면에서는 보인다
  await guest.goto(`${BASE}/sell`);
  await guest.locator(".promo-bar").waitFor();
  await guest.goto(BASE);
  await shot(guest, "01-home");
});
await step("첫 화면 검색은 커뮤니티 글 검색: 비회원에게 업계 라운지 글은 검색되지 않는다", async () => {
  await guest.goto(BASE);
  await guest.getByRole("search").getByRole("textbox").fill("공실");
  await guest.getByRole("search").getByRole("button", { name: "찾기" }).click();
  await guest.waitForURL(/\/lounge\?q=/);
  await guest.getByText("검색 결과").waitFor();
  await guest.locator(".feed-card").first().waitFor();
  const r = await guest.request.get(`${BASE}/api/lounge/posts?q=${encodeURIComponent("매수자")}`);
  const consts = (await import("node:fs")).readFileSync(new URL("../shared/constants.ts", import.meta.url), "utf8");
  const industryIds = [...consts.matchAll(/id: "(\w+)", label: "[^"]+", group: "industry"/g)].map((m) => m[1]);
  if (industryIds.length < 10) throw new Error("업계 게시판 목록을 읽지 못했어요");
  const leaked = (await r.json()).items.filter((p) => industryIds.includes(p.lounge));
  if (leaked.length) throw new Error("비회원 검색에 업계 라운지 글이 나와요");
});
await step("지도: 로그인 없이 매물 핀과 목록이 보이고 호스텔·숙박 필터가 된다", async () => {
  await guest.goto(`${BASE}/map`);
  await guest.locator(".price-pin").first().waitFor();
  await guest.evaluate(() => sessionStorage.setItem("bp_map_view", JSON.stringify({ c: [37.555, 126.97], z: 13 })));
  await guest.goto(`${BASE}/map?stay=1`);
  await guest.getByText("올린 사람이 숙박 매물로 표시한 것만").waitFor();
  await guest.waitForTimeout(800);
  const n = await guest.locator(".listing-card").count();
  if (n < 3) throw new Error(`숙박 매물이 ${n}개뿐`);
  const notStay = await guest.locator(".listing-card").filter({ hasNotText: "숙박" }).count();
  if (notStay) throw new Error("숙박이 아닌 매물이 섞임");
  await guest.waitForTimeout(1200);
  await shot(guest, "02-map-stay");
});
await step("지도: 필지를 누르면 필지 정보 패널이 열린다 (개발 모드 예시 값)", async () => {
  await guest.goto(`${BASE}/map`);
  await guest.locator(".price-pin").first().waitFor();
  const box = await guest.locator(".map").boundingBox();
  await guest.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.75);
  await guest.getByText("용도지역").first().waitFor();
  await guest.getByText("개발용 예시 값이에요").waitFor();
  await guest.getByText(/역삼동 상업용 건물 실거래/).waitFor();
  if ((await guest.locator(".deal.maybe").count()) < 1) throw new Error("이 필지일 수 있는 거래 표시가 없음");
  await guest.waitForTimeout(600);
  await shot(guest, "03-map-parcel");
});
await step("비회원: 실거래는 3건만, 필지는 하루 3곳까지 보고 그다음엔 가입 안내", async () => {
  if ((await guest.locator(".deal").count()) > 3) throw new Error("비회원에게 실거래가 3건 넘게 보임");
  await guest.getByText(/건 중 3건만 보여요/).waitFor();
  // 앞 단계에서 쓴 횟수를 지우고 처음부터 셈
  await guest.evaluate(() => localStorage.removeItem("bp_guest_parcels"));
  const box = await guest.locator(".map").boundingBox();
  await guest.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.75);
  await guest.getByText(/비회원 무료 조회 오늘 2번 남았어요/).waitFor();
  for (const [x, y] of [[0.45, 0.85], [0.15, 0.9]]) {
    await guest.mouse.click(box.x + box.width * x, box.y + box.height * y);
    await guest.getByText("개발용 예시 값이에요").waitFor();
  }
  await guest.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.65);
  await guest.getByText("오늘 무료로 볼 수 있는 필지를 다 봤어요").waitFor();
  await guest.getByText("카카오로 시작").first().waitFor();
  await shot(guest, "03b-map-guest-limit");
});
let listingId;
await step("매물 상세: 법정 표시 사항과 문의가 된다 (비회원)", async () => {
  await guest.goto(`${BASE}/map`);
  await guest.locator(".listing-card").filter({ hasNotText: "소유자 직접" }).first().click();
  await guest.getByRole("link", { name: "자세히 보기 · 문의" }).click();
  await guest.locator("main").getByText("등록번호").first().waitFor(); // 바닥글의 사업자등록번호와 겹치지 않게 본문에서만
  listingId = guest.url().split("/").pop();
  await guest.getByLabel("이름", { exact: true }).fill("홍길동");
  await guest.getByLabel("연락처", { exact: true }).fill("010-1234-5678");
  await guest.getByRole("checkbox").check();
  await shot(guest, "04-listing-detail");
  await guest.getByRole("button", { name: "중개사에게 문의 보내기" }).click();
  await guest.getByText("문의를 중개사님께 보냈어요").waitFor();
});
await step("비회원: 업계 라운지는 잠겨 있고, 토픽 글은 읽되 댓글은 로그인 후", async () => {
  await guest.goto(`${BASE}/lounge/building`);
  await guest.getByText("업계 사람만 보는 라운지예요").waitFor();
  const api = await guest.request.get(`${BASE}/api/lounge/posts?lounge=building`);
  if (![401, 403].includes(api.status())) throw new Error("업계 라운지 글이 비회원에게 열려 있어요: " + api.status());
  // 업계 라운지 글 주소(공유 링크 등)를 열면 제목 없이 인증 안내만
  await guest.goto(`${BASE}/lounge/post/1`);
  await guest.getByText("인증한 업계 사람만 읽는 글이에요").waitFor();
  if (await guest.getByText("요즘 매수자들 대출 문의가 확 줄었네요").count()) throw new Error("잠긴 업계 글 제목이 비회원에게 보여요");
  // 첫 화면: 업계 라운지 입구는 게시판 이름만, 업계 글 제목은 없음
  await guest.goto(`${BASE}/`);
  await guest.locator(".ind-invite").waitFor();
  await guest.waitForTimeout(800);
  for (const t of ["요즘 매수자들 대출 문의가 확 줄었네요", "운용사가 중소형 빌딩 안 사는 진짜 이유"]) if (await guest.getByText(t).count()) throw new Error("첫 화면에 업계 글 제목이 비회원에게 보여요: " + t);
  await guest.goto(`${BASE}/lounge/free`);
  await guest.locator(".feed-card").first().click();
  await guest.waitForURL(/\/lounge\/post\/\d+/);
  const postUrl = guest.url();
  // 비회원도 먼저 써 두고, 보낼 때 가입으로 (쓴 내용은 돌아오면 그대로)
  await guest.getByPlaceholder(/먼저 써 두고/).fill("저도 비슷한 고민 중이에요");
  await guest.getByRole("link", { name: "가입하고 댓글 달기" }).click();
  await guest.waitForURL(/\/signup\?next=/);
  await guest.getByText("가입하면 쓰던 댓글로 돌아가요").waitFor();
  await guest.goto(postUrl);
  if ((await guest.getByPlaceholder(/먼저 써 두고/).inputValue()) !== "저도 비슷한 고민 중이에요") throw new Error("비회원이 쓴 댓글이 남아 있지 않아요");
  await guest.locator(".related, .waiting-home").first().waitFor(); // 같은 게시판에 다른 글이 없으면 빈 칸 대신 답을 기다리는 질문
  if (await guest.getByText("아직 다른 글이 없어요").count()) throw new Error("글 아래에 빈 칸이 보여요");
});
await step("비회원이 업계 인증에 가면 순서와 가입이 먼저 보인다, 빈 댓글로 가입 버튼을 누르면 입력칸으로 보낸다", async () => {
  await guest.goto(`${BASE}/verify?type=lounge`);
  await guest.getByText("업계 인증은 가입하고 바로 해요").waitFor();
  await guest.getByRole("link", { name: /가입하기/ }).last().waitFor();
  await guest.goto(`${BASE}/lounge/free`);
  await guest.locator(".feed-card").first().click();
  await guest.waitForURL(/\/lounge\/post\/\d+/);
  await guest.getByPlaceholder(/먼저 써 두고/).fill("");
  await guest.getByRole("link", { name: "가입하고 댓글 달기" }).click();
  await guest.getByText("댓글을 먼저 써 주세요").waitFor();
  if (!/\/lounge\/post\//.test(guest.url())) throw new Error("빈 댓글인데 가입 화면으로 넘어갔어요");
});
await step("비회원이 매물 등록에 가면 로그인 안내가 나온다", async () => {
  await guest.goto(`${BASE}/listings/new`);
  await guest.getByText("로그인이 필요해요").waitFor();
});

// 2. 새 회원: 가입 → 회사 이메일 인증 → 글쓰기(실명 경고) → 댓글
const member = await newPage();
const email = `new-${stamp}@budongpan.test`;
let postUrl;
await step("가입 후 회사 이메일로 업계 인증 (공유 링크로 들어와 가입 경로가 남는다)", async () => {
  await member.goto(`${BASE}/lounge?from=shorts&c=e2e`);
  await member.waitForURL((u) => !u.search.includes("from="), { timeout: 5000 }); // 주소창의 경로 표시는 지워져요
  await member.goto(`${BASE}/signup`);
  await member.getByLabel("이메일").fill(email);
  await member.getByLabel("비밀번호").fill(PW);
  for (const c of await member.getByRole("checkbox").all()) await c.check();
  await member.getByRole("button", { name: "가입", exact: true }).click();
  await member.getByText("가입을 환영해요").waitFor();
  await member.getByRole("button", { name: /업계 인증 \(라운지\)/ }).click();
  await member.locator("select").nth(0).selectOption("building");
  await member.locator("select").nth(1).selectOption("y4");
  await member.getByPlaceholder("name@company.co.kr").fill("me@gmail.com");
  await member.getByRole("button", { name: "인증번호 받기" }).click();
  await member.getByText("개인 메일(네이버·지메일 등)은 쓸 수 없어요").waitFor();
  await member.getByPlaceholder("name@company.co.kr").fill("me@samplecompany.co.kr");
  await member.getByRole("button", { name: "인증번호 받기" }).click();
  await member.getByText("부동산 회사 메일로 확인되지 않는 주소예요").waitFor(); // 부동산 회사 메일만 바로 인증
  await member.getByPlaceholder("name@company.co.kr").fill(`me@${REALTY_EMAIL_DOMAINS[0]}`);
  await member.getByRole("button", { name: "인증번호 받기" }).click();
  const code = (await member.locator(".notice b").innerText()).trim();
  await member.getByPlaceholder("인증번호 6자리").fill(code);
  await member.getByRole("button", { name: "확인", exact: true }).click();
  await member.getByText("업계 인증이 끝났어요").waitFor();
});
await step("글쓰기: 실명이 있으면 경고 후 올라가고, 업종·연차만 보인다", async () => {
  await member.goto(`${BASE}/lounge/write?lounge=building`);
  await member.getByLabel("제목").fill("테스트 글 " + stamp);
  await member.getByLabel("내용").fill("젠스타메이트 김철수 팀장님이 그러던데 요즘 매수 문의가 많대요.");
  await member.getByRole("button", { name: "올리기" }).click();
  await member.getByText("실명이 들어 있는 것 같아요").waitFor();
  await shot(member, "05-name-warning");
  await member.getByRole("button", { name: "그래도 올리기" }).click();
  await member.waitForURL(/\/lounge\/post\/\d+/);
  postUrl = member.url();
  await member.getByText("빌딩중개 · 4~6년").first().waitFor();
  if (await member.getByText(email).count()) throw new Error("이메일이 보임");
});
await step("댓글 달기", async () => {
  await member.getByPlaceholder("댓글은 업종·연차로만 보여요").fill("테스트 댓글입니다");
  await member.getByRole("button", { name: "댓글 달기" }).click();
  await member.getByText("테스트 댓글입니다").waitFor();
  await member.getByText("글쓴이").first().waitFor();
  await shot(member, "06-post");
});
await step("알림: 다른 회원이 댓글을 달면 글쓴이 알림 종에 숫자가 뜨고, 알림함에서 글로 간다", async () => {
  // 헤드리스 크롬은 알림 권한을 늘 '거부'로 보여서, 처음 쓰는 브라우저처럼 '아직 안 물음'으로 둬요
  const askable = () => Object.defineProperty(Notification, "permission", { get: () => "default" });
  const b2 = await newPage();
  await b2.context().addInitScript(askable);
  await member.context().addInitScript(askable);
  await login(b2, "broker@budongpan.test");
  await b2.goto(postUrl);
  await b2.getByPlaceholder("댓글은 업종·연차로만 보여요").fill("알림 테스트 댓글");
  await b2.getByRole("button", { name: "댓글 달기" }).click();
  await b2.getByText("알림 테스트 댓글").waitFor();
  await b2.getByText("이 글에 새 댓글이 달리면 알려 드릴까요?").waitFor(); // 댓글 단 사람에게 알림 받기 안내
  await member.goto(BASE);
  await member.locator(".bell .bell-dot", { hasText: "1" }).waitFor();
  await member.locator(".bell").click();
  await member.getByText("내 글에 새 댓글").waitFor();
  await member.getByText("알림 테스트 댓글").waitFor();
  await shot(member, "06b-notifications");
  await member.getByText("내 글에 새 댓글").click();
  await member.waitForURL(postUrl);
  await member.getByText("이 글에 댓글이 달리면 바로 알려 드릴까요?").waitFor(); // 글쓴이에게 알림 받기 안내
  await member.goto(BASE);
  await member.locator(".bell").waitFor();
  await member.waitForTimeout(800);
  if (await member.locator(".bell .bell-dot").count()) throw new Error("읽은 뒤에도 알림 숫자가 남음");
  // 글쓴이 자신의 댓글은 알림을 만들지 않아요 (앞 단계의 '테스트 댓글입니다')
  const n = await member.evaluate(() => fetch("/api/notifications").then((r) => r.json()));
  if (n.items.length !== 1) throw new Error("알림 개수 " + n.items.length);
  await b2.context().close();
});
await step("앱: 출시 예정·홈 화면 추가 안내, 매니페스트·서비스 워커·앱 링크 파일이 있다", async () => {
  await guest.goto(`${BASE}/app`);
  await guest.getByRole("heading", { name: "부동판 앱, 출시 예정이에요" }).waitFor();
  await guest.getByText("댓글·채택 알림").waitFor();
  const r = await guest.evaluate(async () => {
    const m = await fetch("/manifest.webmanifest").then((x) => x.json());
    const sw = await fetch("/sw.js");
    const al = await fetch("/.well-known/assetlinks.json");
    const reg = await navigator.serviceWorker.getRegistration();
    return { icons: m.icons.length, start: m.start_url, sw: sw.status, al: al.status, alType: al.headers.get("content-type"), alBody: await al.text(), reg: !!reg };
  });
  if (r.icons < 3 || r.start !== "/?from=pwa" || r.sw !== 200 || r.al !== 200 || !r.alType?.includes("json") || r.alBody !== "[]" || !r.reg) throw new Error(JSON.stringify(r));
});

await step("건물주·임차인 모임: 가입만 하면 역할·말머리·동네로 글을 쓰고, 답을 채택한다", async () => {
  const nb = await newPage();
  await nb.goto(`${BASE}/signup`);
  await nb.getByLabel("이메일").fill(`town-${stamp}@budongpan.test`);
  await nb.getByLabel("비밀번호").fill(PW);
  for (const c of await nb.getByRole("checkbox").all()) await c.check();
  await nb.getByRole("button", { name: "가입", exact: true }).click();
  await nb.getByText("가입을 환영해요").waitFor();
  // 업계 라운지 글쓰기는 막힘
  await nb.goto(`${BASE}/lounge/write?lounge=building`);
  await nb.getByText("업계 인증이 필요해요").waitFor();
  await nb.goto(`${BASE}/lounge/write?lounge=tenants`);
  await nb.getByRole("radio", { name: "임차인·사장님" }).click();
  await nb.getByRole("button", { name: "질문", exact: true }).click();
  await nb.getByText("가장 도움 된 댓글을 '채택'할 수 있어요").waitFor();
  await nb.getByLabel("동네 (선택)").fill("성수동");
  await nb.getByLabel("제목").fill("모임 글 " + stamp);
  await nb.getByLabel("내용").fill("1층 카페 임대료 재계약 앞두고 있어요. 요즘 인상 폭이 어느 정도인가요?");
  await nb.getByRole("button", { name: "올리기" }).click();
  await nb.waitForURL(/\/lounge\/post\/\d+/);
  await nb.locator(".author", { hasText: "임차인·사장님" }).first().waitFor();
  await nb.locator(".badge.area", { hasText: "성수동" }).waitFor();
  await nb.locator(".badge.tagb", { hasText: "질문" }).waitFor();
  const url = nb.url();
  // 업계 인증한 회원은 모임에서 업종·연차로 댓글을 달 수 있어요
  await member.goto(url);
  await member.getByRole("radio", { name: "빌딩중개 · 4~6년" }).click();
  await member.getByPlaceholder("댓글은 고른 역할로만 보여요").fill("요즘은 5% 안팎이 많아요");
  await member.getByRole("button", { name: "댓글 달기" }).click();
  await member.getByText("요즘은 5% 안팎이 많아요").waitFor();
  if (await member.getByRole("button", { name: "이 답변 채택" }).count()) throw new Error("글쓴이가 아닌데 채택 버튼이 보임");
  // 글쓴이가 답변을 채택
  await nb.reload();
  await nb.getByRole("button", { name: "이 답변 채택" }).click();
  await nb.getByText("글쓴이가 채택한 답변").waitFor();
  await nb.locator(".badge.green", { hasText: "해결" }).waitFor();
  // 토픽은 업계 인증 없이도 쓰고, 업계 라운지는 들어갈 수 없어요
  await nb.goto(`${BASE}/lounge/write?lounge=market`);
  await nb.getByRole("radio", { name: "건물주·임대인" }).click();
  await nb.getByLabel("제목").fill("토픽 글 " + stamp);
  await nb.getByLabel("내용").fill("금리 내려가면 꼬마빌딩 매수 문의가 다시 늘까요?");
  await nb.getByRole("button", { name: "올리기" }).click();
  await nb.waitForURL(/\/lounge\/post\/\d+/);
  await nb.locator(".badge", { hasText: "시장·뉴스 토픽" }).waitFor();
  await nb.locator(".author", { hasText: "건물주" }).first().waitFor();
  await nb.goto(`${BASE}/lounge?ch=industry`);
  await nb.getByText("업계 사람만 보는 라운지예요").waitFor();
  await nb.goto(`${BASE}/lounge?ch=topic`);
  await nb.getByText("토픽 글 " + stamp).waitFor();
  // 비회원도 읽을 수 있고, 말머리·동네로 모아 볼 수 있어요
  await guest.goto(`${BASE}/lounge/tenants?area=${encodeURIComponent("성수동")}&tag=${encodeURIComponent("질문")}`);
  await guest.locator(".feed-card", { hasText: "모임 글 " + stamp }).waitFor();
  await guest.goto(`${BASE}/lounge?ch=local`);
  await guest.locator(".area-finder .chip", { hasText: "논현동" }).waitFor(); // 글이 없는 동네도 기본 버튼으로
  await guest.locator(".area-finder .chip", { hasText: "성수동" }).click();
  await guest.getByRole("heading", { name: /성수동\s*이야기/ }).waitFor();
  await guest.locator(".feed-card", { hasText: "모임 글 " + stamp }).locator(".solved-tag").waitFor();
  await shot(nb, "06b-open-board");
  await nb.close();
  await member.goto(postUrl); // 다음 단계(신고·이의)는 처음 쓴 라운지 글에서 이어져요
});

// 3. 권리침해 신고 → 바로 임시 비공개 → 글쓴이 이의 → 운영자 다시 공개
await step("권리침해 신고 시 바로 임시 비공개", async () => {
  // 업계 라운지 글은 업계 인증한 회원만 볼 수 있어서, 다른 인증 회원이 신고해요
  const other = await newPage();
  await login(other, "broker@budongpan.test");
  await other.goto(postUrl);
  await other.getByRole("button", { name: "신고" }).first().click();
  await other.getByText("명예훼손·사생활 침해 (권리침해)").click();
  await other.locator(".modal").getByRole("button", { name: "신고", exact: true }).click();
  await other.getByText("임시로 가려 둘게요").waitFor();
  await other.reload();
  await other.getByText("임시 비공개된 글").first().waitFor();
  if (await other.getByText("젠스타메이트").count()) throw new Error("가려진 글 내용이 보임");
  if (await other.getByText("테스트 댓글입니다").count()) throw new Error("가려진 글의 댓글이 보임");
});
await step("글쓴이는 이의 제기를 할 수 있다", async () => {
  await member.reload();
  await member.getByRole("button", { name: /이의 제기/ }).click();
  await member.locator(".modal textarea").fill("사실에 근거한 글입니다");
  await member.getByRole("button", { name: "보내기" }).click();
  await member.getByText("이의를 접수했어요").waitFor();
});

// 4. 중개사: 매물 등록 → 받은 문의 확인
const broker = await newPage();
let brokerListing = "";
await step("중개사: 지도에서 위치를 눌러 매물 등록", async () => {
  await login(broker, "broker@budongpan.test");
  await broker.goto(`${BASE}/listings/new`);
  await broker.locator(".mini-map").waitFor();
  await broker.waitForTimeout(500);
  const box = await broker.locator(".mini-map").boundingBox();
  await broker.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await broker.getByText(/위치를 정했어요|빈칸을 채웠어요/).waitFor();
  await broker.getByLabel(/소재지/).fill("서울 강남구 역삼동 테스트");
  await broker.getByLabel("제목").fill("E2E 테스트 매물 " + stamp);
  await broker.getByLabel(/매매가/).fill("350000");
  await broker.getByText("실제로 중개 의뢰를 받은 매물이고").click();
  await shot(broker, "07-listing-form");
  await broker.getByRole("button", { name: "매물 올리기" }).click();
  await broker.waitForURL(/\/listings\/\d+$/);
  await broker.getByText("E2E 테스트 매물 " + stamp).waitFor();
  brokerListing = broker.url().split("/").pop();
});
await step("중개사: 받은 문의와 성과 리포트(30일 막대)가 보인다", async () => {
  await broker.goto(`${BASE}/me`);
  await broker.getByText("010-1234-5678").first().waitFor();
  await shot(broker, "08-broker-me");
  await broker.getByRole("button", { name: "성과 리포트" }).click();
  await broker.locator(".bars .bar").first().waitFor();
  const n = await broker.locator(".bars .bar-hit").count();
  if (n !== 30) throw new Error(`막대 ${n}개 (30개여야 함)`);
  await broker.locator(".bars .bar-hit").nth(29).hover();
  await broker.locator(".bar-tip").waitFor();
  await shot(broker, "08b-broker-report");
});

// 5. 구인 회사: 서류 인증 신청 → 운영자 승인 → 공고 등록
const company = await newPage();
await step("구인 회사 인증 서류 신청", async () => {
  await company.goto(`${BASE}/signup`);
  await company.getByLabel("이메일").fill(`hr-${stamp}@budongpan.test`);
  await company.getByLabel("비밀번호").fill(PW);
  for (const c of await company.getByRole("checkbox").all()) await c.check();
  await company.getByRole("button", { name: "가입", exact: true }).click();
  await company.getByRole("button", { name: /구인 회사/ }).click();
  await company.getByLabel(/회사 이름/).fill("테스트부동산중개법인");
  await company.getByLabel("사업자등록번호").fill("123-45-67891");
  await company.locator('input[type="file"]').setInputFiles({ name: "biz.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
  await company.getByRole("button", { name: "신청하기" }).click();
  await company.getByText(/사업자등록번호가 맞지 않아요|신청을 받았어요/).waitFor();
  if (await company.getByText("사업자등록번호가 맞지 않아요").count()) {
    await company.getByLabel("사업자등록번호").fill("220-81-62517");
    await company.getByRole("button", { name: "신청하기" }).click();
    await company.getByText("신청을 받았어요").waitFor();
  }
});
const admin = await newPage();
await step("운영자: 서류 확인 후 승인 (서류 삭제), 이의 제기 처리", async () => {
  await login(admin, "admin@budongpan.test");
  await admin.goto(`${BASE}/admin`);
  await admin.getByText("테스트부동산중개법인").waitFor();
  await admin.locator("tr", { hasText: "유튜브 쇼츠" }).filter({ hasText: "shorts · e2e" }).waitFor(); // 가입 경로
  await shot(admin, "09-admin");
  const row = admin.locator("tr", { hasText: "테스트부동산중개법인" });
  const docHref = await row.getByRole("link", { name: "서류 보기" }).getAttribute("href");
  await row.getByRole("button", { name: "승인" }).click();
  await admin.getByText("승인했어요").waitFor();
  const res = await admin.request.get(BASE + docHref);
  if (res.status() !== 404) throw new Error("승인 후에도 서류가 남아 있음: " + res.status());
  await admin.getByRole("button", { name: /이의 제기/ }).click();
  await admin.getByRole("button", { name: "다시 공개" }).first().click();
  await admin.waitForTimeout(500);
  const pr = await admin.request.get(BASE + "/api/lounge/posts/" + postUrl.split("/").pop());
  if ((await pr.json()).post.status !== "visible") throw new Error("다시 공개되지 않음");
});
await step("운영자: 첫 글 초안을 '부동판 운영팀'으로 올리고, 빈 게시판은 접혀 있다", async () => {
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: "첫 글" }).click();
  // 업계 라운지 초안은 운영팀이 올리지 않고 '업계 사람 전달용'으로 복사만 해요 (서버도 막아요)
  const relay = admin.locator(".first-post", { hasText: "사무소 광고, 요즘 어디에" });
  await relay.getByText("업계 사람 전달용").waitFor();
  if (await relay.getByRole("button", { name: "이대로 올리기" }).count()) throw new Error("업계 라운지 초안에 올리기 버튼이 있어요");
  const blocked = await admin.request.post(`${BASE}/api/lounge/posts`, { headers: { "X-Requested-With": "budongpan" }, data: { lounge: "qna", tag: "질문", title: "운영팀 업계 글 " + stamp, body: "막혀야 해요" } });
  if (blocked.status() !== 403) throw new Error("운영팀이 업계 라운지에 글을 쓸 수 있어요: " + blocked.status());
  const item = admin.locator(".first-post", { hasText: "요즘 눈여겨보는 부동산 뉴스" });
  await item.getByRole("button", { name: "이대로 올리기" }).click();
  await item.getByRole("link", { name: "올린 글 보기" }).click();
  await admin.waitForURL(/\/lounge\/post\/\d+/);
  await admin.locator(".author.team", { hasText: "부동판 운영팀" }).first().waitFor();
  // '뜨는 이야기' 후보도 같은 탭에서 올리고, 올린 뒤엔 '올림'으로 바뀌어요 (실명 경고 없이)
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: "첫 글" }).click();
  const hot = admin.locator(".first-post", { hasText: "공인중개사 합격 후 첫 1년" });
  await hot.getByRole("button", { name: "이대로 올리기" }).click();
  await hot.getByRole("link", { name: "올린 글 보기" }).waitFor();
  // 동네별 첫 질문은 동네 이름이 붙어 그 동네 페이지에 모여요
  const areaQ = admin.locator(".first-post", { hasText: "신당동 상가건물을 본다면" });
  if (!decodeURIComponent(await areaQ.getByRole("link", { name: "고쳐서 올리기" }).getAttribute("href")).includes("area=신당동")) throw new Error("고쳐서 올리기 링크에 동네가 없어요");
  await areaQ.getByRole("button", { name: "이대로 올리기" }).click();
  await areaQ.getByRole("link", { name: "올린 글 보기" }).waitFor();
  await shot(admin, "10b-area-posts");
  await admin.locator(".first-post", { hasText: "첫 건물 준비, 무엇부터" }).getByRole("button", { name: "이대로 올리기" }).waitFor();
  await admin.goto(`${BASE}/lounge/area/${encodeURIComponent("신당동")}`);
  await admin.locator(".feed-card", { hasText: "신당동 상가건물을 본다면" }).waitFor();
  await admin.goBack().catch(() => {});
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: "첫 글" }).click();
  await admin.locator(".first-post", { hasText: "요즘 눈여겨보는 부동산 뉴스" }).getByRole("link", { name: "올린 글 보기" }).click();
  await admin.waitForURL(/\/lounge\/post\/\d+/);
  // 업계 인증 회원에게도 운영팀으로 보이고, 회원은 답할 수 있어요
  await member.goto(admin.url());
  await member.locator(".author.team").first().waitFor();
  await member.goto(postUrl);
});
await step("커뮤니티: 첫 화면은 글 피드, 새 글이 올라오면 '새 글' 알림이 뜨고 채널로 오간다", async () => {
  await guest.goto(`${BASE}/lounge`);
  await guest.locator(".channel-bar .ch.on", { hasText: "전체" }).waitFor();
  await guest.locator(".feed-card", { hasText: "운용사 AM 연차별 연봉" }).waitFor();
  // 비회원 피드에는 업계 라운지 글이 섞이지 않아요
  if (await guest.locator(".feed-card", { hasText: "근생 꼬마빌딩 매도 의뢰" }).count()) throw new Error("비회원에게 업계 라운지 글이 보임");
  await guest.locator(".cm-rail .bd-head", { hasText: "업종별 방" }).click(); // 게시판 목록은 묶음별로 접혀 있다
  await guest.locator(".cm-rail .bd-row", { hasText: "빌딩중개" }).waitFor();
  // 보고 있는 동안 다른 회원이 글을 쓰면 15초 안에 '새 글 N개 보기'가 뜬다
  const mk = await member.request.post(`${BASE}/api/lounge/posts`, { headers: { "X-Requested-With": "budongpan" }, data: { lounge: "free", title: "실시간 글 " + stamp, body: "방금 올라온 글이에요" } });
  if (!mk.ok()) throw new Error("글 쓰기 실패: " + (await mk.text()));
  const pill = guest.getByRole("button", { name: /새 글 \d+개 보기/ });
  await pill.waitFor({ timeout: 40000 });
  await shot(guest, "06c-lounge-live");
  await pill.click();
  await guest.locator(".feed-card.fresh", { hasText: "실시간 글 " + stamp }).waitFor();
  // 채널 바: 뜨는 이야기 → 토픽 → 그 묶음의 게시판
  await guest.locator(".channel-bar").getByRole("tab", { name: "뜨는 이야기" }).click();
  await guest.waitForURL(/ch=hot/);
  await guest.locator(".channel-bar").getByRole("tab", { name: "토픽", exact: true }).click();
  await guest.waitForURL(/ch=topic/);
  await guest.locator(".channel-bar").getByRole("tab", { name: "자유", exact: true }).click();
  await guest.waitForURL(/\/lounge\/free/);
  await guest.locator(".board-hero h1", { hasText: "자유" }).waitFor();
  await guest.locator(".feed-card", { hasText: "실시간 글 " + stamp }).waitFor();
});
await step("운영자: 신고된 글을 지우며 작성자를 7일 제한, 회원은 사유를 보고, 해제하면 다시 쓴다", async () => {
  const H = { "X-Requested-With": "budongpan" };
  const mk = await member.request.post(`${BASE}/api/lounge/posts`, { headers: H, data: { lounge: "free", title: "제재 테스트 " + stamp, body: "신고될 글이에요" } });
  if (!mk.ok()) throw new Error("글 쓰기 실패: " + (await mk.text()));
  const pid = (await mk.json()).id;
  const rep = await broker.request.post(`${BASE}/api/reports`, { headers: H, data: { target_type: "post", target_id: pid, reason: "abuse", detail: "욕설" } });
  if (!rep.ok()) throw new Error("신고 실패: " + (await rep.text()));
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: /^신고/ }).click();
  const row = admin.locator("tr", { hasText: "제재 테스트 " + stamp });
  await row.getByLabel("작성자 조치").selectOption("d7");
  await row.getByLabel("제재 사유").fill("다른 회원에게 욕설");
  await row.getByRole("button", { name: "삭제·조치" }).click();
  await admin.getByText("처리했어요").waitFor();
  // 제한 중에는 글을 못 쓰고, 내 정보에 사유와 기간이 보여요
  const blocked = await member.request.post(`${BASE}/api/lounge/posts`, { headers: H, data: { lounge: "free", title: "제한 중 글", body: "써지면 안 돼요" } });
  if (blocked.status() !== 403 || (await blocked.json()).error !== "restricted") throw new Error("제한 중인데 글이 써짐: " + blocked.status());
  await member.goto(`${BASE}/me`);
  await member.locator(".me-notice.on", { hasText: "다른 회원에게 욕설" }).waitFor();
  await member.locator(".me-notice", { hasText: "7일 제한" }).waitFor();
  await shot(member, "15-sanction-me");
  // 운영자가 소명을 받아 해제
  await admin.reload();
  await admin.getByRole("button", { name: /^신고/ }).click();
  admin.once("dialog", (d) => d.accept("소명 확인"));
  await admin.locator("tr", { hasText: "다른 회원에게 욕설" }).getByRole("button", { name: "해제" }).click();
  await admin.getByText("제한을 풀었어요").waitFor();
  const ok = await member.request.post(`${BASE}/api/lounge/posts`, { headers: H, data: { lounge: "free", title: "해제 후 글 " + stamp, body: "다시 쓸 수 있어요" } });
  if (!ok.ok()) throw new Error("해제 후에도 글을 못 씀: " + (await ok.text()));
  await member.goto(`${BASE}/me`);
  await member.locator(".me-notice", { hasText: "제한 해제" }).waitFor();
  if (await member.locator(".me-notice.on").count()) throw new Error("해제했는데 제한 표시가 남음");
});
await step("운영자 계정은 매물을 올릴 수 없다 (API)", async () => {
  const r = await admin.request.post(`${BASE}/api/listings`, { headers: { "X-Requested-With": "budongpan" }, data: {} });
  if (r.status() !== 403) throw new Error("status " + r.status());
});
await step("구인 회사: 승인 후 공고 등록", async () => {
  await company.goto(`${BASE}/jobs/new`);
  await company.getByLabel("공고 제목").fill("테스트 컨설턴트 채용 " + stamp);
  await company.getByLabel("상세 내용").fill("테스트 공고입니다");
  await company.getByLabel("지원 이메일").fill("jobs@example.com");
  await company.getByText("실제로 채용하는 자리이고").click();
  await company.getByRole("button", { name: "공고 올리기" }).click();
  await company.waitForURL(/\/jobs\/\d+$/);
  await company.getByText("테스트부동산중개법인").first().waitFor();
});

// 5-2. 건물주(소유자) 직접 매물: 등기부 인증 → 운영자 승인 → 매물 등록(검수 중, 비공개) → 운영자 검수 → 공개
const owner = await newPage();
const ownerName = "김건물" + stamp.slice(-3);
let ownerListing = "";
await step("건물주: 등기부등본으로 인증 신청", async () => {
  await owner.goto(`${BASE}/signup`);
  await owner.getByLabel("이메일").fill(`owner-${stamp}@budongpan.test`);
  await owner.getByLabel("비밀번호").fill(PW);
  for (const c of await owner.getByRole("checkbox").all()) await c.check();
  await owner.getByRole("button", { name: "가입", exact: true }).click();
  await owner.getByRole("button", { name: /건물주/ }).click();
  await owner.getByLabel(/소유자 이름/).fill(ownerName);
  await owner.getByLabel(/연락처/).fill("010-2222-3333");
  await owner.getByLabel(/부동산 소재지/).fill("서울 마포구 연남동 000-00");
  await owner.locator('input[type="file"]').setInputFiles({ name: "deed.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
  await owner.getByRole("button", { name: "신청하기" }).click();
  await owner.getByText("신청을 받았어요").waitFor();
});
await step("운영자: 건물주 인증 승인", async () => {
  await admin.goto(`${BASE}/admin`);
  const row = admin.locator("tr", { hasText: ownerName });
  await row.waitFor();
  await row.getByRole("button", { name: "승인" }).click();
  await admin.getByText("승인했어요").waitFor();
});
await step("건물주: 매물을 올리면 검수 전에는 공개되지 않는다", async () => {
  await owner.goto(`${BASE}/listings/new`);
  await owner.getByText("건물주 직접 매물이에요").waitFor();
  await owner.locator(".mini-map").waitFor();
  await owner.waitForTimeout(500);
  const box = await owner.locator(".mini-map").boundingBox();
  await owner.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await owner.getByText(/위치를 정했어요|빈칸을 채웠어요/).waitFor();
  await owner.getByLabel(/소재지/).fill("서울 마포구 연남동 000-00");
  await owner.getByLabel("제목").fill("건물주 직접 매물 " + stamp);
  await owner.getByLabel(/매매가/).fill("280000");
  await owner.getByText("제 소유(등기부상 소유자) 부동산이고").click();
  await owner.getByRole("button", { name: "매물 올리기" }).click();
  await owner.waitForURL(/\/listings\/\d+$/);
  ownerListing = owner.url().split("/").pop();
  await owner.getByText("운영자가 인증한 부동산과 같은 매물인지 확인하고 있어요").waitFor();
  const r = await guest.request.get(`${BASE}/api/listings/${ownerListing}`);
  if (r.status() !== 404) throw new Error("검수 전인데 공개됨: " + r.status());
});
await step("운영자 검수 후 '소유자 직접' 매물로 공개된다", async () => {
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: /매물 검수/ }).click();
  await admin.getByText("건물주 직접 매물 " + stamp).waitFor();
  await admin.getByRole("button", { name: "공개 승인" }).first().click();
  await admin.waitForTimeout(500);
  await guest.goto(`${BASE}/listings/${ownerListing}`);
  await guest.getByText("등기사항증명서로 소유자를 확인했어요").waitFor();
  await guest.getByRole("button", { name: "소유자에게 문의 보내기" }).waitFor();
  if (await guest.getByText("010-2222-3333").count()) throw new Error("건물주 연락처가 보임");
  await shot(guest, "14-owner-listing");
});
await step("전속: 확인 없이 '전속'은 못 쓰고, 계약서·등기부를 내 운영자가 승인하면 '전속'이 붙는다", async () => {
  const H = { "X-Requested-With": "budongpan" };
  const bad = await broker.request.post(`${BASE}/api/listings`, { headers: H, data: { title: "전속 역삼 빌딩", property_type: "building", deal_type: "sale", price: 100000, address: "서울 강남구 역삼동", lat: 37.5, lng: 127.03, confirmTruth: true } });
  if (bad.status() !== 400 || (await bad.json()).error !== "exclusive_unverified") throw new Error("확인 없이 '전속' 제목이 저장됨: " + bad.status());
  await broker.goto(`${BASE}/listings/${brokerListing}`);
  await broker.getByRole("button", { name: "전속 표시 신청" }).click();
  const pdf = { name: "doc.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") };
  await broker.getByLabel(/전속중개계약서 사본/).setInputFiles(pdf);
  await broker.getByLabel(/등기사항전부증명서/).setInputFiles(pdf);
  const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await broker.getByLabel(/계약일/).fill(d(-1));
  await broker.getByLabel("유효기간 만료일").fill(d(90));
  await broker.getByText("의뢰인과 전속중개계약을 맺었고").click();
  await broker.getByRole("button", { name: "신청하기" }).click();
  await broker.getByText("운영자가 서류를 확인하고 있어요").waitFor();
  await admin.goto(`${BASE}/admin`);
  await admin.getByRole("button", { name: /전속 확인/ }).click();
  const row = admin.locator("tr", { hasText: "E2E 테스트 매물 " + stamp });
  await row.waitFor();
  await row.getByRole("button", { name: "승인" }).click();
  await admin.getByText("확인할 신청이 없어요").waitFor();
  await guest.goto(`${BASE}/listings/${brokerListing}`);
  await guest.locator(".ex-tag", { hasText: "전속" }).first().waitFor();
});
await step("매물 내놓기 안내 페이지", async () => {
  await guest.goto(`${BASE}/sell`);
  await guest.getByText("중개사 없이 직접 내놓기").waitFor();
  await guest.getByText("중개 매물 무료로 올리기").waitFor();
});

// 회원 탈퇴: 비밀번호 확인 후 개인정보 삭제, 같은 이메일로 다시 가입 가능
await step("회원 탈퇴 후 로그인은 안 되고, 같은 이메일로 다시 가입할 수 있다", async () => {
  const p = await newPage();
  const quitEmail = `quit-${stamp}@budongpan.test`;
  await p.goto(`${BASE}/signup`);
  await p.getByLabel("이메일").fill(quitEmail);
  await p.getByLabel("비밀번호").fill(PW);
  for (const c of await p.getByRole("checkbox").all()) await c.check();
  await p.getByRole("button", { name: "가입", exact: true }).click();
  await p.getByText("가입을 환영해요").waitFor();
  await p.goto(`${BASE}/me`);
  await p.getByRole("button", { name: "회원 탈퇴" }).click();
  await p.getByLabel("비밀번호 확인").fill("wrong-password");
  await p.getByText("위 내용을 확인했고, 탈퇴할게요.").click();
  await p.getByRole("button", { name: "탈퇴하기" }).click();
  await p.getByText("비밀번호가 맞지 않아요").waitFor();
  await p.getByLabel("비밀번호 확인").fill(PW);
  await p.getByRole("button", { name: "탈퇴하기" }).click();
  await p.waitForURL((u) => u.pathname === "/");
  const me = await (await p.request.get(BASE + "/api/auth/me")).json();
  if (me.user) throw new Error("탈퇴 후에도 로그인 상태");
  const bad = await p.request.post(BASE + "/api/auth/login", { headers: { "X-Requested-With": "budongpan" }, data: { email: quitEmail, password: PW } });
  if (bad.status() !== 401) throw new Error("탈퇴한 계정으로 로그인됨: " + bad.status());
  const again = await p.request.post(BASE + "/api/auth/signup", { headers: { "X-Requested-With": "budongpan" }, data: { email: quitEmail, password: PW, agreeTerms: true, agreePrivacy: true } });
  if (!again.ok()) throw new Error("같은 이메일 재가입 실패: " + again.status());
});

await step("사이트맵에 공개 매물과 고정 페이지가 들어간다", async () => {
  const res = await guest.request.get(BASE + "/sitemap.xml");
  const xml = await res.text();
  if (!res.ok() || !/application\/xml/.test(res.headers()["content-type"] || "")) throw new Error("sitemap 응답 이상");
  if (!xml.includes("https://budongpan.com/sell") || !/\/listings\/\d+/.test(xml)) throw new Error("sitemap 내용 부족");
  // 누구나 읽는 게시판은 들어가고, 업계 라운지 게시판은 빠진다
  if (!xml.includes("https://budongpan.com/lounge/pay<") || !xml.includes("https://budongpan.com/lounge/owners<")) throw new Error("sitemap 에 공개 게시판이 없음");
  if (xml.includes("https://budongpan.com/lounge/coop<") || xml.includes("https://budongpan.com/lounge/appraisal<")) throw new Error("sitemap 에 업계 라운지 게시판이 들어감");
});

// 6. 보안: CSRF 헤더 없는 쓰기 요청은 거절
await step("관심 매물: 비회원은 로그인으로, 회원은 담고 내 정보에서 본다", async () => {
  const fan = await newPage();
  await fan.goto(`${BASE}/listings/${listingId}`);
  await fan.getByRole("button", { name: /관심/ }).click();
  await fan.waitForURL(/\/login/);
  await fan.goto(`${BASE}/signup?next=${encodeURIComponent(`/listings/${listingId}`)}`);
  await fan.getByLabel("이메일").fill(`fan-${stamp}@example.com`);
  await fan.getByLabel("비밀번호").fill(PW);
  for (const c of await fan.getByRole("checkbox").all()) await c.check();
  await fan.getByRole("button", { name: "가입", exact: true }).click();
  await fan.waitForURL(new RegExp(`/listings/${listingId}`));
  await fan.getByRole("button", { name: /관심/ }).click();
  await fan.getByText("관심 매물에 담았어요", { exact: false }).waitFor();
  await fan.reload();
  await fan.locator('.btn.fav[aria-pressed="true"]').waitFor();
  const favTitle = (await fan.locator("h1").first().innerText()).trim();
  // 지도 목록 카드의 하트도 같은 상태로 보이고, 눌러도 카드(패널)는 열리지 않는다
  await fan.goto(`${BASE}/map`);
  const card = fan.locator(".listing-card").filter({ has: fan.locator(".t", { hasText: favTitle }) }).first();
  await card.locator('.fav-heart[aria-pressed="true"]').waitFor();
  await card.locator(".fav-heart").click();
  await fan.getByText("관심 매물에서 뺐어요").waitFor();
  if (await fan.locator(".panel .panel-acts").count()) throw new Error("하트를 눌렀는데 매물 패널이 열림");
  await card.locator(".fav-heart").click();
  await card.locator('.fav-heart[aria-pressed="true"]').waitFor();
  await fan.goto(`${BASE}/me`);
  await fan.locator(".tabs").getByRole("button", { name: "관심 매물" }).waitFor();
  await fan.locator(".me-stat", { hasText: "관심 매물" }).getByText("1", { exact: true }).waitFor();
  await fan.locator(`a[href="/listings/${listingId}"]`).waitFor();
  await shot(fan, "14-favorites");
});

await step("카카오: 처음엔 약관 동의 후 가입, 다음엔 바로 로그인, 비밀번호 없이 탈퇴", async () => {
  const k = await newPage();
  await k.goto(`${BASE}/login?next=%2Fmap`);
  await k.getByText("카카오로 로그인").click();
  await k.waitForURL(/\/signup\/kakao/);
  await k.getByText("카카오테스트").waitFor();
  await shot(k, "15-kakao-consent");
  await k.getByText("모두 동의").click();
  await k.getByRole("button", { name: "가입 완료" }).click();
  await k.waitForURL(/\/map/);
  const me1 = await (await k.request.get(`${BASE}/api/auth/me`)).json();
  if (!me1.user?.kakao || me1.user.hasPassword !== false || me1.user.email !== `kakao-${stamp}@example.com`) throw new Error("카카오 가입 정보 " + JSON.stringify(me1.user));
  await k.request.post(`${BASE}/api/auth/logout`, { headers: { "X-Requested-With": "budongpan" } });
  await k.goto(`${BASE}/login`);
  await k.getByText("카카오로 로그인").click();
  await k.waitForURL((u) => u.pathname === "/");
  const me2 = await (await k.request.get(`${BASE}/api/auth/me`)).json();
  if (me2.user?.id !== me1.user.id) throw new Error("다시 로그인했는데 다른 계정");
  // 같은 이메일로 이메일 가입·로그인은 막힘
  const pw = await k.request.post(`${BASE}/api/auth/login`, { headers: { "X-Requested-With": "budongpan" }, data: { email: `kakao-${stamp}@example.com`, password: "whatever123" } });
  if (pw.status() === 200) throw new Error("카카오 계정에 비밀번호 로그인이 됨");
  await k.goto(`${BASE}/me`);
  await k.locator(".me-row", { hasText: "카카오" }).getByText("연결됨 · 이 계정으로 바로 로그인해요").waitFor();
  await k.locator(".me-tag.kakao").waitFor();
  await k.getByRole("button", { name: "회원 탈퇴" }).click();
  await k.getByPlaceholder("탈퇴").fill("탈퇴");
  await k.getByText("위 내용을 확인했고").click();
  await k.getByRole("button", { name: "탈퇴하기" }).click();
  await k.waitForURL((u) => u.pathname === "/");
});

await step("구글: 약관 동의 후 가입, 다음엔 바로 로그인, 내 정보에 연결 표시", async () => {
  const g = await newPage();
  await g.goto(`${BASE}/login?next=%2Flounge`);
  await g.getByText("구글로 로그인").click();
  await g.waitForURL(/\/signup\/google/);
  await g.getByRole("heading", { name: "구글로 가입하기" }).waitFor();
  await g.getByText("구글테스트").waitFor();
  await g.getByText("모두 동의").click();
  await g.getByRole("button", { name: "가입 완료" }).click();
  await g.waitForURL(/\/lounge/);
  const me1 = await (await g.request.get(`${BASE}/api/auth/me`)).json();
  if (!me1.user?.google || me1.user.kakao || me1.user.hasPassword !== false || me1.user.email !== `google-${stamp}@example.com`) throw new Error("구글 가입 정보 " + JSON.stringify(me1.user));
  await g.request.post(`${BASE}/api/auth/logout`, { headers: { "X-Requested-With": "budongpan" } });
  await g.goto(`${BASE}/login`);
  await g.getByText("구글로 로그인").click();
  await g.waitForURL((u) => u.pathname === "/");
  const me2 = await (await g.request.get(`${BASE}/api/auth/me`)).json();
  if (me2.user?.id !== me1.user.id) throw new Error("다시 로그인했는데 다른 계정");
  await g.goto(`${BASE}/me`);
  await g.locator(".me-row", { hasText: "구글" }).getByText("연결됨 · 이 계정으로 바로 로그인해요").waitFor();
  await g.locator(".me-row", { hasText: "카카오" }).getByRole("link", { name: "연결" }).waitFor();
  // 비밀번호도 다른 로그인도 없으면 끊기 버튼이 없다 (API도 거절)
  if (await g.locator(".me-row", { hasText: "구글" }).getByRole("button", { name: "끊기" }).count()) throw new Error("유일한 로그인 방법인데 끊기 버튼이 보임");
  const un = await g.request.post(`${BASE}/api/auth/google/unlink`, { headers: { "X-Requested-With": "budongpan" } });
  if (un.status() !== 400) throw new Error("유일한 로그인 방법인데 끊기가 됨");
  await g.close();
});

await step("검색: 페이지마다 제목·설명이 다르고, 쓰기 화면은 검색 제외", async () => {
  const map = await (await guest.request.get(`${BASE}/map`)).text();
  if (!map.includes("<title>토지·건물 지도")) throw new Error("지도 제목");
  const ld = await (await guest.request.get(`${BASE}/listings/${listingId}`)).text();
  if (!/<title>[^<]+ · [^<]+ \| 부동판<\/title>/.test(ld) || !ld.includes(`og:url" content="https://budongpan.com/listings/${listingId}"`)) throw new Error("매물 제목·주소");
  const nw = await (await guest.request.get(`${BASE}/listings/new`)).text();
  if (!nw.includes('content="noindex"')) throw new Error("쓰기 화면 noindex 없음");
});

await step("CSRF: 헤더 없는 쓰기 요청 거절", async () => {
  const r = await guest.request.post(`${BASE}/api/reports`, { data: { target_type: "post", target_id: 1, reason: "spam" } });
  if (r.status() !== 403) throw new Error("status " + r.status());
});

await step("설정: 메일 인증 가능 여부(mailEnabled)를 알려 준다", async () => {
  const cfg = await (await guest.request.get(`${BASE}/api/config`)).json();
  if (cfg.mailEnabled !== true) throw new Error("로컬(개발)에서 mailEnabled 가 true 가 아님: " + cfg.mailEnabled);
});

await step("갓 가입한 계정의 권리침해 신고는 바로 가리지 않고 운영자 확인으로 간다", async () => {
  const p = await newPage();
  const H = { "X-Requested-With": "budongpan" };
  const su = await p.request.post(`${BASE}/api/auth/signup`, { headers: H, data: { email: `fresh-${stamp}@example.com`, password: PW, agreeTerms: true, agreePrivacy: true } });
  if (!su.ok()) throw new Error("가입 실패 " + su.status());
  const mk = await member.request.post(`${BASE}/api/lounge/posts`, { headers: H, data: { lounge: "free", title: "새 계정 신고 확인 " + stamp, body: "그대로 보여야 해요" } });
  if (!mk.ok()) throw new Error("글 쓰기 실패 " + mk.status());
  const { id } = await mk.json();
  const r = await p.request.post(`${BASE}/api/reports`, { headers: H, data: { target_type: "post", target_id: id, reason: "rights" } });
  const j = await r.json();
  if (!r.ok() || j.hidden !== false) throw new Error("새 계정 신고로 바로 가려짐: " + JSON.stringify(j));
  const view = await guest.request.get(`${BASE}/api/lounge/posts/${id}`);
  if (!view.ok()) throw new Error("신고 뒤 글이 안 보임 " + view.status());
});

await step("비회원 권리침해 신고: 연락처는 메일·전화 꼴, 같은 IP 에서 바로 가리기는 하루 한 번", async () => {
  const H = { "X-Requested-With": "budongpan" };
  const mk = async (n) => {
    const r = await member.request.post(`${BASE}/api/lounge/posts`, { headers: H, data: { lounge: "free", title: `비회원 신고 확인 ${n} ` + stamp, body: "확인용 글이에요" } });
    if (!r.ok()) throw new Error("글 쓰기 실패 " + r.status());
    return (await r.json()).id;
  };
  const g = await newPage();
  const a = await mk(1), b = await mk(2);
  const bad = await g.request.post(`${BASE}/api/reports`, { headers: H, data: { target_type: "post", target_id: a, reason: "rights", contact: "아무말" } });
  if (bad.status() !== 400) throw new Error("이상한 연락처가 통과: " + bad.status());
  const r1 = await (await g.request.post(`${BASE}/api/reports`, { headers: H, data: { target_type: "post", target_id: a, reason: "rights", contact: "010-1234-5678" } })).json();
  if (r1.hidden !== true) throw new Error("첫 신고가 바로 가려지지 않음: " + JSON.stringify(r1));
  const r2 = await (await g.request.post(`${BASE}/api/reports`, { headers: H, data: { target_type: "post", target_id: b, reason: "rights", contact: "who@example.com" } })).json();
  if (r2.hidden !== false) throw new Error("같은 IP 두 번째 신고도 바로 가려짐: " + JSON.stringify(r2));
});

// 7. 모바일 화면
const mobile = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await step("채팅: 방에 들어가 바로 대화하고, 비회원은 구경만, 신고·운영자 삭제는 모두의 화면에서 바로 사라진다", async () => {
  const apiLogin = async (pg, email) => {
    const r = await pg.request.post(BASE + "/api/auth/login", { headers: { "X-Requested-With": "budongpan" }, data: { email, password: PW } });
    if (!r.ok()) throw new Error("로그인 실패 " + email);
  };
  const a = await newPage();
  const g = await newPage();
  const m = await newPage();
  const op = await newPage();
  await apiLogin(a, "hr@budongpan.test");
  await apiLogin(m, "member@budongpan.test");
  await apiLogin(op, "admin@budongpan.test");
  await a.goto(`${BASE}/lounge/chat`);
  await a.locator(".room-card", { hasText: "부동산 수다방" }).click();
  await a.getByRole("button", { name: "건물주·임대인" }).click();
  await a.locator(".cc-input").waitFor();
  await g.goto(`${BASE}/lounge/chat/talk`);
  await g.locator(".cc-gate").getByText("가입하기").waitFor();
  await m.goto(`${BASE}/lounge/chat/talk`);
  await m.getByRole("button", { name: /업계 ·/ }).click();
  await m.locator(".cc-input").waitFor();
  // 첫 화면 오른쪽 채팅창으로 붙은 다른 창도 접속에 잡히니 3명 이상이면 돼요
  await a.locator(".ch-online", { hasText: /([3-9]|\d\d)명 접속 중/ }).waitFor();
  const hello = `e2e 채팅 ${stamp}`;
  await a.locator(".cc-input").fill(hello);
  await a.keyboard.press("Enter");
  await g.locator(".bubble", { hasText: hello }).waitFor({ timeout: 5000 });
  await m.locator(".msg", { hasText: hello }).getByText("건물주·임대인").waitFor();
  // 실명 경고는 채팅에도
  await m.locator(".cc-input").fill("젠스타메이트 요즘 채용 많이 하나요?");
  await m.locator(".cc-send").click();
  await m.getByText("실명이 들어 있는 것 같아요").waitFor();
  await m.getByRole("button", { name: "그래도 올리기" }).click();
  await a.locator(".bubble", { hasText: "젠스타메이트" }).waitFor({ timeout: 5000 });
  // 권리침해 신고 → 바로 가려짐
  const target = a.locator(".msg", { hasText: "젠스타메이트" });
  await target.locator(".bubble").click();
  await target.locator(".msg-act").click();
  await a.getByLabel(/명예훼손/).check();
  await a.getByRole("button", { name: "신고", exact: true }).click();
  await g.locator(".bubble", { hasText: "젠스타메이트" }).waitFor({ state: "detached", timeout: 5000 });
  // 운영자 삭제
  await op.goto(`${BASE}/lounge/chat/talk`);
  op.once("dialog", (d) => d.accept());
  const mine = op.locator(".msg", { hasText: hello });
  await mine.locator(".bubble").click();
  await mine.getByRole("button", { name: "삭제" }).click();
  await g.locator(".bubble", { hasText: hello }).waitFor({ state: "detached", timeout: 5000 });
  // 업계인 라운지 방은 업계 인증한 사람만
  await a.goto(`${BASE}/lounge/chat/industry`);
  await a.locator(".locked-card").waitFor();
  await shot(m, "chat-room");
  for (const x of [a, g, m, op]) await x.context().close();
});

await step("모임: 회원이 모임을 만들고, 다른 회원이 참여해 대화하고, 승인제·내보내기·닫기가 된다", async () => {
  const apiLogin = async (pg, email) => {
    const r = await pg.request.post(BASE + "/api/auth/login", { headers: { "X-Requested-With": "budongpan" }, data: { email, password: PW } });
    if (!r.ok()) throw new Error("로그인 실패 " + email);
  };
  const host = await newPage();
  const mem = await newPage();
  const g = await newPage();
  await apiLogin(host, "hr@budongpan.test");
  await apiLogin(mem, "member@budongpan.test");
  for (const p of [host, mem]) p.on("dialog", (d) => d.accept());
  const name = `망원 건물주 ${stamp}`;
  await host.goto(`${BASE}/lounge/chat`);
  await host.getByRole("link", { name: "모임 만들기" }).click();
  await host.getByLabel("모임 이름").fill(name);
  await host.getByRole("button", { name: /임대 관리/ }).click();
  await host.getByLabel(/동네/).fill("망원동");
  await host.locator(".field", { hasText: "나는 어떻게" }).getByRole("button", { name: "건물주·임대인" }).click();
  await host.getByRole("button", { name: "모임 만들기" }).click();
  await host.waitForURL(/\/lounge\/chat\/g\//);
  const url = host.url();
  await host.locator(".cc-input").fill("반갑습니다, 망원동 건물주 모임이에요");
  await host.keyboard.press("Enter");
  // 비회원은 목록에서 찾아 구경
  await g.goto(`${BASE}/lounge/chat`);
  await g.locator(".group-card", { hasText: name }).click();
  await g.locator(".bubble", { hasText: "반갑습니다" }).waitFor();
  await g.locator(".cc-gate").getByText("가입하기").waitFor();
  // 회원 참여 → 대화, 방장 표시
  await mem.goto(url);
  await mem.locator(".join-box").getByRole("button", { name: "임차인·사장님" }).click();
  await mem.getByRole("button", { name: "모임 참여하기" }).click();
  await mem.locator(".msg", { hasText: "반갑습니다" }).locator(".mw-host").waitFor();
  await mem.locator(".cc-input").fill("1층 카페 임차인이에요");
  await mem.keyboard.press("Enter");
  await g.locator(".bubble", { hasText: "1층 카페" }).waitFor({ timeout: 5000 });
  // 방장이 내보내면 바로 끊기고 다시 참여 못 함
  const target = host.locator(".msg", { hasText: "1층 카페" });
  await target.locator(".bubble").click();
  await target.getByRole("button", { name: "내보내기" }).click();
  await mem.locator(".cc-gate", { hasText: "내보냈어요" }).waitFor({ timeout: 5000 });
  const again = await mem.request.post(`${BASE}/api/chat/groups/${url.split("/").pop()}/join`, { headers: { "X-Requested-With": "budongpan" }, data: { as: "tenant" } });
  if (again.status() !== 403) throw new Error("내보낸 사람이 다시 참여함");
  // 승인제·링크로만 모임: 목록에 안 나오고, 승인 전엔 대화가 안 보임
  await host.goto(`${BASE}/lounge/chat/new`);
  await host.getByLabel("모임 이름").fill(`비공개 스터디 ${stamp}`);
  await host.getByRole("button", { name: /투자·스터디/ }).click();
  await host.getByRole("button", { name: "방장 승인" }).click();
  await host.getByRole("button", { name: "링크로만" }).click();
  await host.locator(".field", { hasText: "나는 어떻게" }).getByRole("button", { name: "투자·매수 준비" }).click();
  await host.getByRole("button", { name: "모임 만들기" }).click();
  await host.waitForURL(/\/lounge\/chat\/g\//);
  const url2 = host.url();
  const list = await (await g.request.get(`${BASE}/api/chat/groups`)).json();
  if (list.items.some((x) => x.name.startsWith("비공개 스터디"))) throw new Error("링크로만 모임이 목록에 나옴");
  await mem.goto(url2);
  await mem.locator(".group-gate").waitFor();
  await mem.locator(".join-box").getByRole("button", { name: "투자·매수 준비" }).click();
  await mem.getByPlaceholder(/방장에게 한마디/).fill("성수 꼬마빌딩 보는 중");
  await mem.getByRole("button", { name: "참여 신청" }).click();
  await mem.getByText("참여 신청을 보냈어요").waitFor();
  await host.reload();
  await host.getByRole("button", { name: "참여 신청 1" }).click();
  await host.getByRole("button", { name: "승인" }).click();
  await mem.reload();
  await mem.locator(".cc-input").waitFor();
  // 방장이 닫으면 모두 나감
  await host.keyboard.press("Escape");
  await host.getByRole("button", { name: "모임 메뉴" }).click();
  await host.getByRole("button", { name: "모임 닫기" }).click();
  await mem.locator(".cc-gate", { hasText: "모임이 닫혔어요" }).waitFor({ timeout: 5000 });
  await shot(g, "group-room");
  for (const x of [host, mem, g]) await x.context().close();
});

await step("모바일: 첫 화면·지도·라운지", async () => {
  await mobile.goto(BASE);
  await mobile.locator(".tabbar").waitFor();
  await mobile.locator(".tabbar a.active", { hasText: "커뮤니티" }).waitFor();
  await mobile.locator(".tabbar a", { hasText: "채팅" }).waitFor();
  await mobile.locator(".home-cm .feed-card").first().waitFor();
  await shot(mobile, "10-mobile-home");
  await mobile.goto(`${BASE}/map`);
  await mobile.locator(".price-pin").first().waitFor();
  await mobile.waitForTimeout(1200);
  await shot(mobile, "11-mobile-map");
  await mobile.goto(`${BASE}/lounge`);
  await mobile.getByText("지금 뜨는 이야기").first().waitFor();
  await mobile.locator(".write-fab").waitFor();
  await mobile.locator(".feed-card").first().waitFor();
  await shot(mobile, "12-mobile-lounge");
  await mobile.goto(`${BASE}/jobs`);
  await mobile.locator(".list-item").first().waitFor();
  await shot(mobile, "13-mobile-jobs");
});

await browser.close();
kakao.close();
google.close();
if (errors.length) {
  console.log("\n브라우저 오류:");
  for (const e of [...new Set(errors)]) console.log(" -", e);
}
console.log(failures ? `\n실패 ${failures}개` : "\n모두 통과");
process.exit(failures || errors.length ? 1 : 0);
