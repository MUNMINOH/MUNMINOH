// CADENCE 매도·매수 의뢰 → 노션 데이터베이스
// POST https://api.bldgrunner.com/inquiry  (JSON, 사이트 의뢰서가 보냄)
// 환경 변수: NOTION_DB (데이터베이스 ID), NOTION_TOKEN (노션 통합 시크릿, Cloudflare 시크릿으로 저장)
//
// 정기 갱신: Cron Trigger(3시간마다)가 GitHub Actions '매거진 배포'를 실행시킨다.
// GitHub 자체 예약 실행이 자주 빠져서 둔 장치. GH_TOKEN 시크릿이 필요하다
// (GitHub fine-grained 토큰, 이 저장소만, 권한 Actions: Read and write).
const GH_REPO = "MUNMINOH/MUNMINOH";
const GH_WORKFLOW = "magazine-pages.yml";
const GH_REF = "claude/pensive-ptolemy-ycux69";   // 저장소 기본 브랜치

// 방문자 수: POST /visit {vid} → {today, online}
//   vid는 브라우저가 만든 무작위 값(개인 정보 아님). 오늘 방문자 = 한국 날짜 기준 서로 다른 vid 수,
//   지금 접속 = 최근 3분 안에 신호를 보낸 vid 수. Durable Object(COUNTER) 하나가 집계한다.
export class Counter {
  constructor(ctx) {
    this.ctx = ctx;
    this.seen = new Map();   // vid → 마지막 신호 시각 (지금 접속)
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS visits (d TEXT, vid TEXT, PRIMARY KEY (d, vid))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS daily (d TEXT PRIMARY KEY, n INTEGER)");
  }
  async fetch(request) {
    const { vid } = await request.json().catch(() => ({}));
    const now = Date.now();
    const d = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
    if (typeof vid === "string" && /^[a-z0-9]{8,40}$/.test(vid)) {
      const cur = this.sql.exec("INSERT OR IGNORE INTO visits (d, vid) VALUES (?, ?)", d, vid);
      if (cur.rowsWritten > 0) {
        this.sql.exec("INSERT INTO daily (d, n) VALUES (?, 1) ON CONFLICT(d) DO UPDATE SET n = n + 1", d);
        if (Math.random() < 0.02) {   // 가끔 오래된 기록 정리 (30일 넘은 방문 기록)
          const old = new Date(now + 9 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10);
          this.sql.exec("DELETE FROM visits WHERE d < ?", old);
        }
      }
      this.seen.set(vid, now);
    }
    for (const [k, t] of this.seen) if (now - t > 180e3) this.seen.delete(k);
    const row = this.sql.exec("SELECT n FROM daily WHERE d = ?", d).toArray()[0];
    return Response.json({ today: row ? row.n : 0, online: this.seen.size, date: d });
  }
}

const BOT_UA = /bot|crawl|spider|slurp|yeti|daumoa|headless|lighthouse|phantom|puppeteer|playwright|preview|scrap|facebookexternalhit|python|curl|wget|google-inspectiontool|googleother|bingpreview/i;

const ALLOWED_ORIGINS = ["https://cadence.bldgrunner.com", "https://munminoh.github.io"];

async function dispatchRefresh(env) {
  if (!env.GH_TOKEN) { console.log("GH_TOKEN 없음: 정기 갱신을 건너뜀"); return; }
  const res = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${env.GH_TOKEN}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "cadence-refresh",
    },
    body: JSON.stringify({ ref: GH_REF, inputs: { source: "cron" } }),
  });
  console.log("정기 갱신 요청", res.status, res.status === 204 ? "" : await res.text());
}

// 지번 조회: GET /parcel?gu=강남구&dong=역삼동&bun=737&ji=0&san=0
//   국토교통부 건축HUB 건축물대장(표제부·총괄표제부·층별개요) + 서울시 개별공시지가를 모아 돌려준다.
//   키: DATA_GO_KR_KEY (공공데이터포털), SEOUL_KEY (서울 열린데이터광장). 둘 다 Cloudflare 시크릿.
//   같은 지번은 하루 동안 캐시한다. 사이트 출처에서 온 요청만 받는다.
const BDONG = {"종로구":{"cd":"11110","dong":{"청운동":"10100","신교동":"10200","궁정동":"10300","효자동":"10400","창성동":"10500","통의동":"10600","적선동":"10700","통인동":"10800","누상동":"10900","누하동":"11000","옥인동":"11100","체부동":"11200","필운동":"11300","내자동":"11400","사직동":"11500","도렴동":"11600","당주동":"11700","내수동":"11800","세종로":"11900","신문로1가":"12000","신문로2가":"12100","청진동":"12200","서린동":"12300","수송동":"12400","중학동":"12500","종로1가":"12600","공평동":"12700","관훈동":"12800","견지동":"12900","와룡동":"13000","권농동":"13100","운니동":"13200","익선동":"13300","경운동":"13400","관철동":"13500","인사동":"13600","낙원동":"13700","종로2가":"13800","팔판동":"13900","삼청동":"14000","안국동":"14100","소격동":"14200","화동":"14300","사간동":"14400","송현동":"14500","가회동":"14600","재동":"14700","계동":"14800","원서동":"14900","훈정동":"15000","묘동":"15100","봉익동":"15200","돈의동":"15300","장사동":"15400","관수동":"15500","종로3가":"15600","인의동":"15700","예지동":"15800","원남동":"15900","연지동":"16000","종로4가":"16100","효제동":"16200","종로5가":"16300","종로6가":"16400","이화동":"16500","연건동":"16600","충신동":"16700","동숭동":"16800","혜화동":"16900","명륜1가":"17000","명륜2가":"17100","명륜4가":"17200","명륜3가":"17300","창신동":"17400","숭인동":"17500","교남동":"17600","평동":"17700","송월동":"17800","홍파동":"17900","교북동":"18000","행촌동":"18100","구기동":"18200","평창동":"18300","부암동":"18400","홍지동":"18500","신영동":"18600","무악동":"18700"}},"중구":{"cd":"11140","dong":{"무교동":"10100","다동":"10200","태평로1가":"10300","을지로1가":"10400","을지로2가":"10500","남대문로1가":"10600","삼각동":"10700","수하동":"10800","장교동":"10900","수표동":"11000","소공동":"11100","남창동":"11200","북창동":"11300","태평로2가":"11400","남대문로2가":"11500","남대문로3가":"11600","남대문로4가":"11700","남대문로5가":"11800","봉래동1가":"11900","봉래동2가":"12000","회현동1가":"12100","회현동2가":"12200","회현동3가":"12300","충무로1가":"12400","충무로2가":"12500","명동1가":"12600","명동2가":"12700","남산동1가":"12800","남산동2가":"12900","남산동3가":"13000","저동1가":"13100","충무로4가":"13200","충무로5가":"13300","인현동2가":"13400","예관동":"13500","묵정동":"13600","필동1가":"13700","필동2가":"13800","필동3가":"13900","남학동":"14000","주자동":"14100","예장동":"14200","장충동1가":"14300","장충동2가":"14400","광희동1가":"14500","광희동2가":"14600","쌍림동":"14700","을지로6가":"14800","을지로7가":"14900","을지로4가":"15000","을지로5가":"15100","주교동":"15200","방산동":"15300","오장동":"15400","을지로3가":"15500","입정동":"15600","산림동":"15700","충무로3가":"15800","초동":"15900","인현동1가":"16000","저동2가":"16100","신당동":"16200","흥인동":"16300","무학동":"16400","황학동":"16500","서소문동":"16600","정동":"16700","순화동":"16800","의주로1가":"16900","충정로1가":"17000","중림동":"17100","의주로2가":"17200","만리동1가":"17300","만리동2가":"17400"}},"용산구":{"cd":"11170","dong":{"후암동":"10100","용산동2가":"10200","용산동4가":"10300","갈월동":"10400","남영동":"10500","용산동1가":"10600","동자동":"10700","서계동":"10800","청파동1가":"10900","청파동2가":"11000","청파동3가":"11100","원효로1가":"11200","원효로2가":"11300","신창동":"11400","산천동":"11500","청암동":"11600","원효로3가":"11700","원효로4가":"11800","효창동":"11900","도원동":"12000","용문동":"12100","문배동":"12200","신계동":"12300","한강로1가":"12400","한강로2가":"12500","용산동3가":"12600","용산동5가":"12700","한강로3가":"12800","이촌동":"12900","이태원동":"13000","한남동":"13100","동빙고동":"13200","서빙고동":"13300","주성동":"13400","용산동6가":"13500","보광동":"13600"}},"성동구":{"cd":"11200","dong":{"상왕십리동":"10100","하왕십리동":"10200","홍익동":"10300","도선동":"10400","마장동":"10500","사근동":"10600","행당동":"10700","응봉동":"10800","금호동1가":"10900","금호동2가":"11000","금호동3가":"11100","금호동4가":"11200","옥수동":"11300","성수동1가":"11400","성수동2가":"11500","송정동":"11800","용답동":"12200"}},"광진구":{"cd":"11215","dong":{"중곡동":"10100","능동":"10200","구의동":"10300","광장동":"10400","자양동":"10500","화양동":"10700","군자동":"10900"}},"동대문구":{"cd":"11230","dong":{"신설동":"10100","용두동":"10200","제기동":"10300","전농동":"10400","답십리동":"10500","장안동":"10600","청량리동":"10700","회기동":"10800","휘경동":"10900","이문동":"11000"}},"중랑구":{"cd":"11260","dong":{"면목동":"10100","상봉동":"10200","중화동":"10300","묵동":"10400","망우동":"10500","신내동":"10600"}},"성북구":{"cd":"11290","dong":{"성북동":"10100","성북동1가":"10200","돈암동":"10300","동소문동1가":"10400","동소문동2가":"10500","동소문동3가":"10600","동소문동4가":"10700","동소문동5가":"10800","동소문동6가":"10900","동소문동7가":"11000","삼선동1가":"11100","삼선동2가":"11200","삼선동3가":"11300","삼선동4가":"11400","삼선동5가":"11500","동선동1가":"11600","동선동2가":"11700","동선동3가":"11800","동선동4가":"11900","동선동5가":"12000","안암동1가":"12100","안암동2가":"12200","안암동3가":"12300","안암동4가":"12400","안암동5가":"12500","보문동4가":"12600","보문동5가":"12700","보문동6가":"12800","보문동7가":"12900","보문동1가":"13000","보문동2가":"13100","보문동3가":"13200","정릉동":"13300","길음동":"13400","종암동":"13500","하월곡동":"13600","상월곡동":"13700","장위동":"13800","석관동":"13900"}},"강북구":{"cd":"11305","dong":{"미아동":"10100","번동":"10200","수유동":"10300","우이동":"10400"}},"도봉구":{"cd":"11320","dong":{"쌍문동":"10500","방학동":"10600","창동":"10700","도봉동":"10800"}},"노원구":{"cd":"11350","dong":{"월계동":"10200","공릉동":"10300","하계동":"10400","상계동":"10500","중계동":"10600"}},"은평구":{"cd":"11380","dong":{"수색동":"10100","녹번동":"10200","불광동":"10300","갈현동":"10400","구산동":"10500","대조동":"10600","응암동":"10700","역촌동":"10800","신사동":"10900","증산동":"11000","진관동":"11400"}},"서대문구":{"cd":"11410","dong":{"충정로2가":"10100","충정로3가":"10200","합동":"10300","미근동":"10400","냉천동":"10500","천연동":"10600","옥천동":"10700","영천동":"10800","현저동":"10900","북아현동":"11000","홍제동":"11100","대현동":"11200","대신동":"11300","신촌동":"11400","봉원동":"11500","창천동":"11600","연희동":"11700","홍은동":"11800","북가좌동":"11900","남가좌동":"12000"}},"마포구":{"cd":"11440","dong":{"아현동":"10100","공덕동":"10200","신공덕동":"10300","도화동":"10400","용강동":"10500","토정동":"10600","마포동":"10700","대흥동":"10800","염리동":"10900","노고산동":"11000","신수동":"11100","현석동":"11200","구수동":"11300","창전동":"11400","상수동":"11500","하중동":"11600","신정동":"11700","당인동":"11800","서교동":"12000","동교동":"12100","합정동":"12200","망원동":"12300","연남동":"12400","성산동":"12500","중동":"12600","상암동":"12700"}},"양천구":{"cd":"11470","dong":{"신정동":"10100","목동":"10200","신월동":"10300"}},"강서구":{"cd":"11500","dong":{"염창동":"10100","등촌동":"10200","화곡동":"10300","가양동":"10400","마곡동":"10500","내발산동":"10600","외발산동":"10700","공항동":"10800","방화동":"10900","개화동":"11000","과해동":"11100","오곡동":"11200","오쇠동":"11300"}},"구로구":{"cd":"11530","dong":{"신도림동":"10100","구로동":"10200","가리봉동":"10300","고척동":"10600","개봉동":"10700","오류동":"10800","궁동":"10900","온수동":"11000","천왕동":"11100","항동":"11200"}},"금천구":{"cd":"11545","dong":{"가산동":"10100","독산동":"10200","시흥동":"10300"}},"영등포구":{"cd":"11560","dong":{"영등포동":"10100","영등포동1가":"10200","영등포동2가":"10300","영등포동3가":"10400","영등포동4가":"10500","영등포동5가":"10600","영등포동6가":"10700","영등포동7가":"10800","영등포동8가":"10900","여의도동":"11000","당산동1가":"11100","당산동2가":"11200","당산동3가":"11300","당산동4가":"11400","당산동5가":"11500","당산동6가":"11600","당산동":"11700","도림동":"11800","문래동1가":"11900","문래동2가":"12000","문래동3가":"12100","문래동4가":"12200","문래동5가":"12300","문래동6가":"12400","양평동1가":"12500","양평동2가":"12600","양평동3가":"12700","양평동4가":"12800","양평동5가":"12900","양평동6가":"13000","양화동":"13100","신길동":"13200","대림동":"13300","양평동":"13400"}},"동작구":{"cd":"11590","dong":{"노량진동":"10100","상도동":"10200","상도1동":"10300","본동":"10400","흑석동":"10500","동작동":"10600","사당동":"10700","대방동":"10800","신대방동":"10900"}},"관악구":{"cd":"11620","dong":{"봉천동":"10100","신림동":"10200","남현동":"10300"}},"서초구":{"cd":"11650","dong":{"방배동":"10100","양재동":"10200","우면동":"10300","원지동":"10400","잠원동":"10600","반포동":"10700","서초동":"10800","내곡동":"10900","염곡동":"11000","신원동":"11100"}},"강남구":{"cd":"11680","dong":{"역삼동":"10100","개포동":"10300","청담동":"10400","삼성동":"10500","대치동":"10600","신사동":"10700","논현동":"10800","압구정동":"11000","세곡동":"11100","자곡동":"11200","율현동":"11300","일원동":"11400","수서동":"11500","도곡동":"11800"}},"송파구":{"cd":"11710","dong":{"잠실동":"10100","신천동":"10200","풍납동":"10300","송파동":"10400","석촌동":"10500","삼전동":"10600","가락동":"10700","문정동":"10800","장지동":"10900","방이동":"11100","오금동":"11200","거여동":"11300","마천동":"11400"}},"강동구":{"cd":"11740","dong":{"명일동":"10100","고덕동":"10200","상일동":"10300","길동":"10500","둔촌동":"10600","암사동":"10700","성내동":"10800","천호동":"10900","강일동":"11000"}}};
const HUB = "https://apis.data.go.kr/1613000/BldRgstHubService/";

function asList(x) { return !x ? [] : Array.isArray(x) ? x : [x]; }
const num = v => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };

async function hubCall(env, op, p, rows = 100) {
  const q = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, _type: "json", numOfRows: String(rows), pageNo: "1",
    sigunguCd: p.sgg, bjdongCd: p.bjd, platGbCd: p.san ? "1" : "0", bun: p.bun.padStart(4, "0"), ji: p.ji.padStart(4, "0") });
  const res = await fetch(HUB + op + "?" + q, { headers: { Accept: "application/json" } });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`${op}: ${res.status} ${text.slice(0, 120).replace(/\s+/g, " ")}`); }
  const h = j?.response?.header || {};
  if (h.resultCode && h.resultCode !== "00") throw new Error(`${op}: ${h.resultCode} ${h.resultMsg || ""}`);
  return asList(j?.response?.body?.items?.item);
}

function titleOf(it) {
  const park = ["indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt"].reduce((a, k) => a + (num(it[k]) || 0), 0);
  return {
    name: (it.bldNm || "").trim(), dong: (it.dongNm || "").trim(), kind: it.mainAtchGbCdNm || "", reg: it.regstrKindCdNm || "",
    use: it.mainPurpsCdNm || "", useEtc: (it.etcPurps || "").trim(), struct: it.strctCdNm || "",
    plat: num(it.platArea), arch: num(it.archArea), tot: num(it.totArea), far: num(it.vlRatEstmTotArea),
    bcRat: num(it.bcRat), vlRat: num(it.vlRat), up: num(it.grndFlrCnt), down: num(it.ugrndFlrCnt),
    approved: String(it.useAprDay || "").trim(), elev: (num(it.rideUseElvtCnt) || 0) + (num(it.emgenUseElvtCnt) || 0),
    parking: park, height: num(it.heit), addr: (it.platPlc || "").trim(), road: (it.newPlatPlc || "").trim(),
  };
}

// 서울 열린데이터광장 IndividuallyPostedLandPriceService
//   /KEY/json/서비스/시작/끝/SIGUNGU_NM/BJDONG_NM/BONBEON/BUBEON/PILGI_CD/YEAR  (YEAR 필수, PILGI_CD 1 토지·2 임야)
async function landYear(key, p, year) {
  const seg = [p.gu, p.dong, p.bun, p.ji, p.san ? "2" : "1", String(year)].map(encodeURIComponent).join("/");
  const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/IndividuallyPostedLandPriceService/1/5/${seg}/`);
  const j = JSON.parse(await res.text());
  const body = j.IndividuallyPostedLandPriceService || {};
  const code = (body.RESULT || j.RESULT || {}).CODE || "";
  if (code === "INFO-200") return null;
  if (code && code !== "INFO-000") throw new Error(code);
  const row = asList(body.row)[0];
  return row && num(row.JIGA) ? { year: +row.YEAR || year, month: String(row.BASE_MON || ""), price: num(row.JIGA) } : null;
}
async function landPrices(key, p) {
  const now = new Date(Date.now() + 9 * 3600e3), y = now.getUTCFullYear();
  const years = Array.from({ length: 11 }, (_, i) => y - i);
  const got = await Promise.allSettled(years.map(yr => landYear(key, p, yr)));
  const prices = got.filter(g => g.status === "fulfilled" && g.value).map(g => g.value).sort((a, b) => b.year - a.year);
  if (!prices.length) {
    const err = got.find(g => g.status === "rejected");
    if (err) throw err.reason;
    return { source: "서울시", prices: [] };
  }
  return { source: "서울시", prices };
}

async function parcel(env, url) {
  const gu = (url.searchParams.get("gu") || "").trim(), dong = (url.searchParams.get("dong") || "").trim();
  const bun = (url.searchParams.get("bun") || "").replace(/\D/g, ""), ji = (url.searchParams.get("ji") || "0").replace(/\D/g, "") || "0";
  const san = url.searchParams.get("san") === "1";
  const g = BDONG[gu];
  if (!g || !g.dong[dong] || !bun || bun.length > 4 || ji.length > 4) return { status: 400, body: { ok: false, error: "bad_query" } };
  const p = { gu, dong, sgg: g.cd, bjd: g.dong[dong], bun: String(+bun), ji: String(+ji), san };
  const out = { ok: true, query: { gu, dong, bun: p.bun, ji: p.ji, san, pnu: p.sgg + p.bjd + (san ? "2" : "1") + p.bun.padStart(4, "0") + p.ji.padStart(4, "0") },
    titles: [], recap: null, floors: [], zones: [], land: null, errors: [] };
  const jobs = [];
  if (env.DATA_GO_KR_KEY) {
    jobs.push(hubCall(env, "getBrTitleInfo", p).then(r => { out.titles = r.map(titleOf); }).catch(e => out.errors.push(String(e.message || e))));
    jobs.push(hubCall(env, "getBrRecapTitleInfo", p, 10).then(r => { out.recap = r.length ? titleOf(r[0]) : null; }).catch(e => out.errors.push(String(e.message || e))));
    jobs.push(hubCall(env, "getBrJijiguInfo", p, 50).then(r => {   // 지역·지구·구역 (용도지역 등)
      const seen = new Set();
      out.zones = r.map(it => ({ gb: it.jijiguGbCdNm || "", name: (it.jijiguCdNm || it.etcJijigu || "").trim(), repr: it.reprYn === "1" || it.reprYn === "Y" }))
        .filter(z => z.name && !seen.has(z.gb + z.name) && seen.add(z.gb + z.name));
    }).catch(e => console.log("jijigu", String(e.message || e))));   // 보조 정보라 실패해도 결과는 캐시한다
    jobs.push(hubCall(env, "getBrFlrOulnInfo", p, 200).then(r => {
      out.floors = r.map(it => ({ dong: (it.dongNm || "").trim(), gb: it.flrGbCdNm || "", no: num(it.flrNo), name: (it.flrNoNm || "").trim(),
        use: (it.etcPurps || it.mainPurpsCdNm || "").trim(), area: num(it.area), main: it.mainAtchGbCdNm || "" }));
    }).catch(e => out.errors.push(String(e.message || e))));
  } else out.errors.push("building: not_configured");
  const seoulKey = env.SEOUL_KEY || (url.searchParams.get("t") === "sample" ? "sample" : "");   // sample: 운영자 점검용(최대 5건)
  if (seoulKey) jobs.push(landPrices(seoulKey, p).then(r => { out.land = r; }).catch(e => out.errors.push("land: " + String(e.message || e))));
  else out.errors.push("land: not_configured");
  await Promise.all(jobs);
  return { status: 200, body: out };
}

// 구별 점포·개폐업: GET /gustore → 서울 열린데이터광장 상권분석서비스(점포-자치구, VwsmSignguStorW)
//   최근 두 분기를 구별로 합쳐 돌려준다. 하루 동안 캐시.
async function seoulPage(key, svc, a, b) {
  const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/${svc}/${a}/${b}/`);
  const j = JSON.parse(await res.text());
  const body = j[svc] || {};
  const code = (body.RESULT || j.RESULT || {}).CODE || "";
  if (code && code !== "INFO-000") throw new Error(`${svc} ${code}`);
  return { total: body.list_total_count || 0, rows: asList(body.row) };
}
async function guStore(env) {
  const key = env.SEOUL_KEY;
  if (!key) return { ok: false, error: "not_configured" };
  const byQ = {};
  let total = 0, firstQ = "";
  for (let page = 0; page < 8; page++) {
    const { total: t, rows } = await seoulPage(key, "VwsmSignguStorW", page * 1000 + 1, page * 1000 + 1000);
    total = t;
    if (page === 0 && rows[0]) firstQ = String(rows[0].STDR_YYQU_CD || "");
    for (const r of rows) (byQ[r.STDR_YYQU_CD] = byQ[r.STDR_YYQU_CD] || []).push(r);
    const qs = Object.keys(byQ).sort();
    if (!rows.length || (page + 1) * 1000 >= total) break;
    if (qs.length >= 3) break;   // 최근 두 분기를 다 받았으면 멈춘다 (최신 분기부터 내려온다)
  }
  const qs = Object.keys(byQ).sort().reverse();
  // 최신 분기부터 내려온다는 가정을 확인한다. 정렬이 바뀌었거나 자료가 너무 오래되면 내보내지 않는다.
  if (!qs.length || firstQ !== qs[0]) return { ok: false, error: "order" };
  const now = new Date(Date.now() + 9 * 3600e3), nowQ = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
  const latQ = +qs[0].slice(0, 4) * 4 + (+qs[0].slice(4) - 1);
  if (!(nowQ - latQ <= 4)) return { ok: false, error: "stale" };
  const sum = rows => {
    const g = {};
    for (const r of rows) {
      const x = g[r.SIGNGU_CD_NM] = g[r.SIGNGU_CD_NM] || { stores: 0, open: 0, close: 0, frc: 0, top: {} };
      x.stores += num(r.SIMILR_INDUTY_STOR_CO) || 0; x.open += num(r.OPBIZ_STOR_CO) || 0; x.close += num(r.CLSBIZ_STOR_CO) || 0; x.frc += num(r.FRC_STOR_CO) || 0;
      x.top[r.SVC_INDUTY_CD_NM] = (x.top[r.SVC_INDUTY_CD_NM] || 0) + (num(r.SIMILR_INDUTY_STOR_CO) || 0);
    }
    for (const x of Object.values(g)) x.top = Object.entries(x.top).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return g;
  };
  return { ok: true, source: "서울시 상권분석서비스(점포-자치구)", quarter: qs[0] || "", prevQuarter: qs[1] || "",
           cur: qs[0] ? sum(byQ[qs[0]]) : {}, prev: qs[1] ? sum(byQ[qs[1]]) : {} };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatchRefresh(env));
  },

  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const reply = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

    const url = new URL(request.url);
    if (url.pathname === "/gustore") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
      if (request.method !== "GET") return reply({ ok: false, error: "method" }, 405);
      if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
      const gcors = { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
      const ckey = new Request("https://cache.cadence/gustore/v2");
      const hit = await caches.default.match(ckey);
      if (hit) return new Response(hit.body, { status: 200, headers: { ...gcors, "X-Cache": "hit" } });
      let body;
      try { body = await guStore(env); } catch (e) { body = { ok: false, error: String(e.message || e) }; }
      // 정상은 하루, 실패는 10분만 캐시해 서울 API 장애 때 반복 호출을 막는다
      const ok = body.ok && body.quarter;
      ctx.waitUntil(caches.default.put(ckey, new Response(JSON.stringify(body), { headers: { "Cache-Control": `max-age=${ok ? 86400 : 600}` } })));
      return new Response(JSON.stringify(body), { status: ok ? 200 : 502, headers: gcors });
    }
    if (url.pathname === "/parcel") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
      if (request.method !== "GET") return reply({ ok: false, error: "method" }, 405);
      if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
      const cache = caches.default;
      const ckey = new Request("https://cache.cadence/parcel/v2" + url.search);
      const hit = await cache.match(ckey);
      if (hit) return new Response(hit.body, { status: 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "X-Cache": "hit" } });
      const { status, body } = await parcel(env, url);
      const resp = reply(body, status);
      if (status === 200 && !body.errors.length && (body.titles.length || body.zones.length)) ctx.waitUntil(cache.put(ckey, new Response(JSON.stringify(body), { headers: { "Cache-Control": "max-age=86400" } })));
      return resp;
    }
    if (url.pathname === "/visit") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (request.method !== "POST" || !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false }, 403);
      if (!env.COUNTER) return reply({ ok: false, error: "not_configured" }, 503);
      // 검색엔진 로봇(자바스크립트를 실행하는 구글·네이버·빙 등)과 미리보기 수집기는 세지 않고 숫자만 돌려준다
      const ua = request.headers.get("User-Agent") || "";
      const bot = !ua || BOT_UA.test(ua) || (request.cf && request.cf.botManagement && request.cf.botManagement.verifiedBot);
      const body = bot ? "{}" : await request.text();
      const stub = env.COUNTER.get(env.COUNTER.idFromName("cadence"));
      const res = await stub.fetch("https://counter/visit", { method: "POST", body });
      return reply(await res.json());
    }
    if (url.pathname !== "/inquiry") return reply({ ok: false, error: "not_found" }, 404);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply({ ok: false, error: "method" }, 405);
    if (!ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
    if (!env.NOTION_TOKEN || !env.NOTION_DB) return reply({ ok: false, error: "not_configured" }, 503);

    let b;
    try { b = await request.json(); } catch { return reply({ ok: false, error: "bad_json" }, 400); }
    if (b && b._honey) return reply({ ok: true }); // 스팸 봇은 조용히 무시

    const clip = (v, n) => String(v ?? "").trim().slice(0, n);
    const kind = b["의뢰 종류"] === "매수" ? "매수" : "매도";
    const name = clip(b["이름"], 100);
    const phone = clip(b["연락처"], 40);
    if (!name || phone.replace(/\D/g, "").length < 9) return reply({ ok: false, error: "invalid" }, 400);
    const place = clip(kind === "매도" ? b["건물 위치"] : b["희망 지역"], 200);
    const amount = clip(kind === "매도" ? b["희망 매도가"] : b["예산"], 100);
    const memo = clip(b["문의 내용"], 1900);
    const text = t => (t ? [{ type: "text", text: { content: t } }] : []);

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.NOTION_TOKEN}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: env.NOTION_DB },
        properties: {
          "이름": { title: text(name) },
          "의뢰 종류": { select: { name: kind } },
          "연락처": { phone_number: phone },
          "위치·지역": { rich_text: text(place) },
          "금액": { rich_text: text(amount) },
          "문의 내용": { rich_text: text(memo) },
          "상태": { status: { name: "신규" } },
        },
      }),
    });
    if (!res.ok) {
      console.log("notion error", res.status, await res.text());
      return reply({ ok: false, error: "notion" }, 502);
    }
    return reply({ ok: true });
  },
};
