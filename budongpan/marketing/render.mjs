// 홍보 원고(content.json) → 인스타 카드뉴스 PNG(1080x1350)와 쇼츠 장면 배경 PNG(1080x1920)
// 실행: node budongpan/marketing/render.mjs [content.json] [결과 폴더]
// 필요: playwright (전역 설치 또는 이 저장소 node_modules)
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const src = resolve(process.argv[2] || join(here, "content.json"));
const out = resolve(process.argv[3] || join(here, "out"));
const content = JSON.parse(readFileSync(src, "utf8"));

// 소재 파일명 (CLAUDE.md '마케팅 소재·실험 이름'): 실험번호_처음 쓴 날짜(YYMMDD)_원고ID_바꾼 것_v차수
// 원고에 exp(예: "BP012-B")·variant(바꾼 것)·v(차수)가 없으면 프로젝트 코드 BP 와 v1 을 써요. make_shorts.py 의 asset_name 과 같아야 해요.
export function assetName(item) {
  const day = String(item.date || "").replace(/-/g, "").slice(2, 8);
  const word = (s) => String(s || "").replace(/[\\/:*?"<>|\s]+/g, "");
  return [item.exp || "BP", day, item.id, word(item.variant), `v${item.v || 1}`].filter(Boolean).join("_");
}

const font = (f) => pathToFileURL(join(here, "fonts", f)).href;
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>");
const LOGO = `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#ff5c1b"/><path d="M14 46V24l18-10 18 10v22H38V34H26v12z" fill="#fff"/></svg>`;

const base = `
@font-face{font-family:LS;font-weight:400;src:url(${font("LINESeedKR-Rg.woff2")}) format("woff2")}
@font-face{font-family:LS;font-weight:700;src:url(${font("LINESeedKR-Bd.woff2")}) format("woff2")}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%}
body{font-family:LS,sans-serif;letter-spacing:-0.02em;word-break:keep-all;-webkit-font-smoothing:antialiased}
.logo{display:flex;align-items:center;gap:14px;font-weight:700}
.logo svg{width:44px;height:44px}
`;

// ── 카드뉴스 ──
const cardCss = `${base}
body{width:1080px;height:1350px;position:relative;overflow:hidden;background:#fff;color:#191f28}
.pad{position:absolute;inset:0;padding:110px 96px 150px;display:flex;flex-direction:column}
.foot{position:absolute;left:96px;right:96px;bottom:64px;display:flex;justify-content:space-between;align-items:center;font-size:30px;color:#8b95a1}
.foot .logo{color:#191f28;font-size:32px}
.dark{background:#191f28;color:#fff}.dark .foot .logo{color:#fff}
.brand{background:#ff5c1b;color:#fff}.brand .foot,.brand .foot .logo{color:#fff}
.brand .foot svg rect{fill:#fff}.brand .foot svg path{fill:#ff5c1b}
.kicker{align-self:flex-start;background:#ff5c1b;color:#fff;font-weight:700;font-size:34px;padding:14px 28px;border-radius:999px}
.cover h1{margin-top:auto;font-size:104px;line-height:1.18;font-weight:700}
.cover p{margin-top:40px;font-size:40px;line-height:1.45;color:#b0b8c1}
.cover .glow{position:absolute;right:-220px;top:-220px;width:640px;height:640px;border-radius:50%;background:radial-gradient(circle,rgba(255,92,27,.45),rgba(255,92,27,0) 70%)}
.stat .label{font-size:46px;font-weight:700;color:#4e5968;line-height:1.35}
.stat .num{margin-top:auto;font-size:190px;font-weight:700;line-height:1;color:#191f28;letter-spacing:-0.04em}
.stat .num small{font-size:72px;margin-left:10px;letter-spacing:-0.02em}
.stat .bar{width:120px;height:12px;border-radius:6px;background:#ff5c1b;margin:56px 0 44px}
.stat .sub{font-size:42px;line-height:1.5;color:#333d4b;margin-bottom:auto}
.src{font-size:28px;color:#8b95a1;margin-top:48px;line-height:1.4}
.list h2{font-size:70px;line-height:1.25;font-weight:700}
.list ol{list-style:none;margin-top:64px;display:flex;flex-direction:column;gap:34px}
.list li{display:flex;align-items:center;gap:30px;font-size:44px;line-height:1.35;background:#f2f4f6;border-radius:28px;padding:30px 36px}
.list li b{flex:none;width:64px;height:64px;border-radius:50%;background:#ff5c1b;color:#fff;font-size:34px;display:flex;align-items:center;justify-content:center}
.list .src{margin-top:auto}
.list li b.dot{width:18px;height:18px;margin:0 23px}
.q .label{align-self:flex-start;font-size:36px;font-weight:700;color:#ff5c1b;background:#fff1ea;padding:12px 26px;border-radius:999px}
.q .mark{margin-top:auto;font-size:150px;line-height:1;font-weight:700;color:#ff5c1b}
.q h2{margin-top:18px;font-size:84px;line-height:1.24;font-weight:700}
.q .bar{width:120px;height:12px;border-radius:6px;background:#191f28;margin:52px 0 40px}
.q .sub{font-size:40px;line-height:1.5;color:#4e5968;margin-bottom:auto}
.cta h2{margin-top:auto;font-size:96px;line-height:1.2;font-weight:700}
.cta p{margin-top:40px;font-size:42px;line-height:1.5;opacity:.92}
.cta .pill{margin-top:64px;align-self:flex-start;background:#fff;color:#ff5c1b;font-weight:700;font-size:44px;padding:24px 40px;border-radius:999px}
.cta .hint{margin-top:22px;font-size:32px;opacity:.85;margin-bottom:auto}
`;

function slideHtml(s, i, n) {
  const foot = `<div class="foot"><span class="logo">${LOGO}부동판</span><span>${i + 1} / ${n}</span></div>`;
  if (s.kind === "cover")
    return `<body class="dark cover"><div class="glow"></div><div class="pad">${s.kicker ? `<span class="kicker">${esc(s.kicker)}</span>` : ""}<h1>${esc(s.headline)}</h1><p>${esc(s.sub)}</p></div>${foot}</body>`;
  if (s.kind === "stat")
    return `<body class="stat"><div class="pad"><div class="label">${esc(s.label)}</div><div class="num">${esc(s.big)}<small>${esc(s.unit || "")}</small></div><div class="bar"></div><div class="sub">${esc(s.sub)}</div>${s.source ? `<div class="src">${esc(s.source)}</div>` : ""}</div>${foot}</body>`;
  // list: plain=true 면 번호 대신 점 (순위가 아닌 목록)
  if (s.kind === "list")
    return `<body class="list"><div class="pad"><h2>${esc(s.headline)}</h2><ol>${(s.items || []).map((t, k) => `<li>${s.plain ? `<b class="dot"></b>` : `<b>${k + 1}</b>`}<span>${esc(String(t).replace(/^\d+[.)]\s*/, ""))}</span></li>`).join("")}</ol>${s.source ? `<div class="src">${esc(s.source)}</div>` : ""}</div>${foot}</body>`;
  if (s.kind === "q") // 질문 카드: 지어낸 글 인용이 아니라 던지는 질문
    return `<body class="q"><div class="pad">${s.label ? `<span class="label">${esc(s.label)}</span>` : ""}<div class="mark">Q.</div><h2>${esc(s.headline)}</h2><div class="bar"></div><div class="sub">${esc(s.sub)}</div>${s.source ? `<div class="src">${esc(s.source)}</div>` : ""}</div>${foot}</body>`;
  if (s.kind === "cta")
    return `<body class="brand cta"><div class="pad"><h2>${esc(s.headline)}</h2><p>${esc(s.sub)}</p><span class="pill">budongpan.com</span><span class="hint">프로필 링크에서 바로 열려요</span></div>${foot}</body>`;
  throw new Error("모르는 카드 종류: " + s.kind);
}

// ── 쇼츠 장면 배경 (위 제목 상자·가운데 자막 자리는 비워 둠: shorts/make_short.py 가 그 위에 그려요) ──
const sceneCss = `${base}
body{width:1080px;height:1920px;position:relative;overflow:hidden;color:#fff;background:linear-gradient(180deg,#121a24 0%,#1b2633 55%,#121a24 100%)}
.glow{position:absolute;left:50%;top:700px;width:1100px;height:1100px;margin-left:-550px;border-radius:50%;background:radial-gradient(circle,rgba(255,92,27,.30),rgba(255,92,27,0) 65%)}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:90px 90px}
.zone{position:absolute;left:80px;right:80px;top:470px;height:440px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.label{font-size:50px;font-weight:700;color:#ff8a57}
.big{margin-top:18px;font-size:190px;line-height:1;font-weight:700;letter-spacing:-0.04em;text-shadow:0 8px 40px rgba(0,0,0,.35)}
.big.long{font-size:140px}
.sub{margin-top:30px;font-size:42px;color:#c7ced6}
.foot{position:absolute;left:0;right:0;bottom:150px;display:flex;justify-content:center}
.foot .logo{font-size:46px;color:#fff}.foot .logo svg{width:60px;height:60px}
.foot .url{font-weight:400;color:#c7ced6;margin-left:10px}
`;
const sceneHtml = (sc) =>
  `<body><div class="grid"></div><div class="glow"></div><div class="zone">${sc.label ? `<div class="label">${esc(sc.label)}</div>` : ""}<div class="big${[...(sc.big || "")].length > 6 ? " long" : ""}">${esc(sc.big)}</div>${sc.sub ? `<div class="sub">${esc(sc.sub)}</div>` : ""}</div><div class="foot"><span class="logo">${LOGO}부동판<span class="url">budongpan.com</span></span></div></body>`;

const browser = await chromium.launch();
const page = await browser.newPage();
async function shot(css, body, w, h, file) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${css}</style></head>${body}</html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file });
}

const made = [];
for (const c of content.carousels || []) {
  const dir = join(out, c.id);
  mkdirSync(dir, { recursive: true });
  const base = assetName(c);
  for (const [i, s] of c.slides.entries()) {
    const f = join(dir, `${base}_${String(i + 1).padStart(2, "0")}.png`);
    await shot(cardCss, slideHtml(s, i, c.slides.length), 1080, 1350, f);
  }
  writeFileSync(join(dir, "caption.txt"), c.caption + "\n");
  made.push(`${c.id}: 카드 ${c.slides.length}장 (${base}_01.png …)`);
}
for (const s of content.shorts || []) {
  if (s.lines.length !== s.scenes.length) throw new Error(`${s.id}: 문장 수(${s.lines.length})와 장면 수(${s.scenes.length})가 달라요`);
  const dir = join(out, s.id, "scenes");
  mkdirSync(dir, { recursive: true });
  for (const [i, sc] of s.scenes.entries()) await shot(sceneCss, sceneHtml(sc), 1080, 1920, join(dir, `${String(i + 1).padStart(2, "0")}.png`));
  // shorts/make_short.py --script 형식: 첫 줄 제목, 다음 줄부터 한 줄에 한 문장
  writeFileSync(join(out, s.id, "script.txt"), [s.title, ...s.lines].join("\n") + "\n");
  made.push(`${s.id}: 장면 ${s.scenes.length}개`);
}
await browser.close();
console.log(made.join("\n"));
