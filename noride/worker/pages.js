// 검색 로봇과 링크 미리보기가 읽을 제목·설명·본문을 화면 틀(public/shell.html)에 넣는다.
import { hm, won, dur } from "../public/plan.js";
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt() + ";");
const day = (d) => { const [y, m, n] = d.split("-").map(Number); return `${y}년 ${m}월 ${n}일`; };

export function page(shell, site, data, p) {
  const url = site + (p ? "/c/" + p.s : "/");
  const title = p ? `서울에서 ${p.n} 당일치기${p.won ? `, 왕복 ${won(p.won)} 코스` : ""} | 차 없이` : "차 없이: 버스와 기차로 가는 당일치기 지도";
  const desc = p
    ? p.won ? `${p.n} ${p.v}. ${hm(p.go.d)} ${p.go.from}에서 떠나 ${dur(p.stay)} 머물고 ${hm(p.back.d)} 차로 돌아오는 길. 차표값과 돌아오는 차, 다녀온 사람의 이야기.` : `${p.n} ${p.v}. 서울에서 버스와 기차로 가는 길.`
    : `왕복 예산을 정하면 서울에서 오늘 다녀올 수 있는 도시 ${data.plans.length}곳을 지도에 보여 줍니다. 가는 차, 머무는 시간, 돌아오는 차까지.`;
  const text = p
    ? `<h2>서울에서 ${esc(p.n)} 당일치기</h2>${p.won ? `<p>아침 6시 이후에 떠나 4시간 이상 머무는 주말 왕복은 ${won(p.won)}부터 있습니다. ${hm(p.go.d)} ${esc(p.go.from)} 출발(${esc(p.go.g)}), ${hm(p.go.a)} ${esc(p.go.to)} 도착. ${dur(p.stay)} 머문 뒤 돌아오는 차는 ${hm(p.back.d)} ${esc(p.back.from)} 출발(${esc(p.back.g)})입니다.</p>` : ""}<p>대표 볼거리: ${esc(p.v)}</p>${p.how ? `<p>${esc(p.how)}</p>` : ""}<p class="sub">${day(data.asof)} 시간표 기준. 수도권 전철과 서울남부터미널 버스는 들어 있지 않아 더 싼 길이 있을 수 있습니다.</p>`
    : "";
  const all = `<nav aria-label="도시 전체">${data.plans.map((x) => `<a href="/c/${x.s}">${esc(x.n)}</a>`).join(" ")}</nav>`;
  const head = `<title>${esc(title)}</title>\n<meta name="description" content="${esc(desc)}">\n<link rel="canonical" href="${esc(url)}">\n<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:locale" content="ko_KR">\n<base href="/">`;
  return shell.replace("<!--head-->", () => head).replace("<!--city-->", () => text).replace("<!--all-->", () => all).replace("<!--asof-->", () => day(data.asof));
}
export const sitemap = (site, data) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["/", ...data.plans.map((p) => "/c/" + p.s)].map((u) => `<url><loc>${esc(site + u)}</loc><lastmod>${data.asof}</lastmod></url>`).join("\n")}\n</urlset>\n`;

export function about(env) {
  const who = env.OPERATOR && env.CONTACT_EMAIL ? `<p>운영자: ${esc(env.OPERATOR)}<br>문의와 삭제 요청: ${esc(env.CONTACT_EMAIL)}</p>` : "<p>운영자와 연락처를 정하는 중이라 아직 이야기를 받지 않습니다.</p>";
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>운영과 개인정보 | 차 없이</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><style>:root{color-scheme:light dark}body{font:16px/1.7 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;max-width:640px;margin:auto;padding:28px 16px 60px;word-break:keep-all}h1{font-size:28px}h2{font-size:19px;margin-top:30px}</style></head><body><p><a href="/">차 없이</a></p><h1>운영과 개인정보</h1>${who}
<h2>무엇을 저장하나요</h2><p>이야기를 남기면 도시, 종류, 별명, 내용, 남긴 시각을 저장합니다. 이름, 전화번호, 메일은 묻지 않습니다. 글에 전화번호나 메일이 보이면 저장하지 않으며, 놓친 것은 찾는 대로 가립니다. 글은 지울 때까지 보관합니다.</p><p>도배를 막으려고 접속 주소(IP)를 그날만 쓰는 값과 섞어 알아볼 수 없게 바꾼 뒤 저장하고, 이틀 안에 지웁니다. 신고를 누르면 같은 방식으로 바꾼 값을 신고 기록과 함께 30일쯤 보관한 뒤 지웁니다. 접속 주소 자체는 저장하지 않습니다.</p><p>내 글을 지우는 열쇠, 별명, 고른 조건(예산, 요일, 출발 시각, 머무는 시간, 정렬)은 이용자의 브라우저에 저장해 두었다가 다음에 다시 씁니다.</p>
<h2>글은 어떻게 지우나요</h2><p>글을 남긴 브라우저에서는 첫 화면의 '내가 남긴 이야기'에서 지우기를 누르면 됩니다. 가려진 글도 지울 수 있습니다. 다른 기기라면 위 메일로 알려 주세요. 내 권리를 해치는 글은 신고를 누르거나 메일로 알려 주시면 확인하고 가립니다.</p>
<h2>어떤 글을 가리나요</h2><p>광고, 다른 사람의 개인정보, 욕설과 비방, 가 보지 않고 쓴 거짓 이야기를 가립니다. 서로 다른 접속 주소 세 곳에서 신고하면 먼저 가리고 운영자가 확인합니다.</p>
<h2>시간표</h2><p>국토교통부 TAGO 자료(공공누리 제1유형)를 모은 공개 자료로 계산합니다. 실제와 다를 수 있으니 떠나기 전에 예매 화면에서 확인해 주세요.</p>
<h2>맡긴 곳</h2><p>사이트와 글은 미국 회사 Cloudflare의 서버에 보관하며, 서버가 해외에 있을 수 있습니다. 글꼴은 Google Fonts에서 불러오며, 이때 접속 정보가 Google에 전달될 수 있습니다.</p></body></html>`;
}
