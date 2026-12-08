// 자체 점검: node test.js 임시폴더  (Playwright 필요) — 예시 파일로 화면·엑셀 결과를 확인한다.
const { chromium } = require("playwright");
const XLSX = require("./xlsx.full.min.js");
const assert = require("assert");
const path = require("path"), fs = require("fs");
const tmp = process.argv[2] || __dirname;
const SHEET41 = "41 종교단체일반(지정)";

(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ acceptDownloads: true })).newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto("file://" + path.join(__dirname, "index.html"));
  const text = async (id) => (await page.textContent("#" + id)).trim();
  const grab = async (btn) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click(btn)]);
    return XLSX.read(fs.readFileSync(await dl.path()));
  };

  // 1) 예시 버튼: 점검 결과
  await page.click("#sample");
  assert.equal(await text("cOk"), "2명");          // 홍길동(빈 주민번호 줄은 다른 줄 번호로 채움), 김영희
  assert.equal(await text("cSum"), "합계 990,000원 · 국세청 양식 4줄");
  assert.equal(await text("cFix"), "4명");         // 이철수 생년월일, 김민준 동명이인, 정하나 명부 없음, 윤서준 명부와 번호 다름
  assert.equal(await text("cDrop"), "3줄");        // 2025년, 무명, 0원
  const fix = await text("tFix");
  for (const w of ["생년월일", "같은 이름이 2명", "명부에 없거나", "교인 명부 번호와 다름"]) assert(fix.includes(w), w);
  assert((await text("tOk")).includes("중복 입력"));
  assert((await text("tDrop")).includes("9줄") && !(await text("tDrop")).includes("9원"));
  assert((await text("info")).includes("예시교회"));

  // 2) 국세청 양식: 교인별·헌금일별 한 줄, 같은 날 헌금은 합침, 관리번호 = 날짜 + 교인번호
  const nts = await grab("#down");
  assert.equal(nts.SheetNames[0], "기본정보");
  assert.equal(nts.Sheets["기본정보"].B4.v, "예시교회");
  const rows = XLSX.utils.sheet_to_json(nts.Sheets[SHEET41], { header: 1 });
  assert.equal(rows[2][4], "관리번호");
  assert.deepEqual(rows.slice(4), [
    ["01", "050315-4123456", "김영희", "1 : 금전기부", "20260308A002", "405", "2026-03-08", 10000, 10000, 0],
    ["01", "050315-4123456", "김영희", "1 : 금전기부", "20261220A002", "405", "2026-12-20", 30000, 30000, 0],
    ["01", "900101-1234567", "홍길동", "1 : 금전기부", "20260104A001", "405", "2026-01-04", 350000, 350000, 0],
    ["01", "900101-1234567", "홍길동", "1 : 금전기부", "20260201A001", "405", "2026-02-01", 600000, 600000, 0],
  ]);

  // 3) 작년 자료가 든 양식을 넣어도 옛 줄은 지워진다 + 날짜 셀·앞자리 0 빠진 주민번호 엑셀
  const old = XLSX.read(fs.readFileSync(await (async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#down")]); return dl.path();
  })()));
  XLSX.utils.sheet_add_aoa(old.Sheets[SHEET41], Array.from({ length: 10 }, () => ["01", "x", "옛자료"]), { origin: "A9" });
  const tplPath = path.join(tmp, "작년양식.xlsx"); fs.writeFileSync(tplPath, XLSX.write(old, { type: "buffer", bookType: "xlsx" }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["교회 헌금 대장"], ["헌금자", "주민번호", "헌금일", "헌금액"],
    ["이아라", 101014234567, new Date(2026, 0, 4), 70000],
    ["이아라", 101014234567, new Date(2026, 1, 1), 30000],
    ["이아라", "", new Date(2026, 2, 1), 50000],
  ], { cellDates: true }), "Sheet1");
  const f = path.join(tmp, "a.xlsx"); fs.writeFileSync(f, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  await page.setInputFiles("#f1", f);
  await page.setInputFiles("#f3", tplPath);
  assert.equal(await text("cSum"), "합계 150,000원 · 국세청 양식 3줄");
  assert.equal(await text("cFix"), "0명");
  const r3 = XLSX.utils.sheet_to_json((await grab("#down")).Sheets[SHEET41], { header: 1 }).slice(4);
  assert.equal(r3.length, 3);
  assert.equal(r3[0][1], "010101-4234567");
  assert(/^20260104N\d{4}$/.test(r3[0][4]));
  assert(!JSON.stringify(r3).includes("옛자료"));

  // 4) 점검 결과 엑셀
  assert.deepEqual((await grab("#check")).SheetNames, ["교인별 합계", "확인필요", "뺀 줄", "교인별 상세"]);

  // 5) 1MB 를 넘으면 교인 단위로 나눠 여러 파일
  const split = await page.evaluate(() => {
    const people = Array.from({ length: 1200 }, (_, i) => ({
      name: "교인" + i, id: "9001011234567", tag: "A" + i,
      rows: Array.from({ length: 52 }, (_, w) => ({ date: new Date(Date.UTC(2026, 0, 4 + w * 7)).toISOString().slice(0, 10), amt: 10000 + i })),
    }));
    const out = ntsFiles(new Uint8Array(sampleTemplate()), "41", "405", people);
    const n = out.map((bf) => XLSX.utils.sheet_to_json(XLSX.read(bf).Sheets["41 종교단체일반(지정)"], { header: 1 }).length - 4);
    return { files: out.length, max: Math.max(...out.map((bf) => bf.byteLength)), rows: n.reduce((a, c) => a + c, 0) };
  });
  assert(split.files >= 2 && split.max < 1000000 && split.rows === 1200 * 52, JSON.stringify(split));

  // 6) 머리글이 없으면 알림
  fs.writeFileSync(path.join(tmp, "b.csv"), "가,나\n1,2\n");
  await page.setInputFiles("#f1", path.join(tmp, "b.csv"));
  assert((await text("msg")).includes("열을 찾지 못했습니다"));
  await b.close(); console.log("OK", JSON.stringify(split));
})().catch((e) => { console.error(e); process.exit(1); });
