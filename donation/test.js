// 자체 점검: node test.js 임시폴더  (Playwright 필요) — 예시 파일로 화면·엑셀 결과를 확인한다.
const { chromium } = require("playwright");
const XLSX = require("./xlsx.full.min.js");
const assert = require("assert");
const path = require("path"), fs = require("fs");
const tmp = process.argv[2] || __dirname;

(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ acceptDownloads: true })).newPage();
  await page.goto("file://" + path.join(__dirname, "index.html"));
  const text = async (id) => (await page.textContent("#" + id)).trim();

  // 1) 예시 버튼
  await page.click("#sample");
  assert.equal(await text("cOk"), "2명");          // 홍길동, 김영희
  assert.equal(await text("cSum"), "합계 990,000원");
  assert.equal(await text("cFix"), "3명");         // 이철수(생년월일), 김민준(동명이인), 정하나(명부 없음)
  assert.equal(await text("cDrop"), "3줄");        // 2025년, 무명, 0원
  const fix = await text("tFix");
  assert(fix.includes("생년월일") && fix.includes("같은 이름이 2명") && fix.includes("명부에 없거나"));
  assert((await text("tOk")).includes("중복 입력"));
  assert((await text("tDrop")).includes("9줄") && !(await text("tDrop")).includes("9원"));

  // 2) 실제 엑셀 파일 (안내 줄 위의 머리글, 날짜 셀, 숫자로 저장돼 앞자리 0이 빠진 주민번호)
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["교회 헌금 대장"], ["헌금자", "주민번호", "헌금일", "헌금액"],
    ["이아라", 101014234567, new Date(2026, 0, 4), 70000],
    ["이아라", 101014234567, new Date(2026, 1, 1), 30000],
    ["(주)예시", "124-81-00998", new Date(2026, 5, 30), 1000000],
  ], { cellDates: true }), "Sheet1");
  const f = path.join(tmp, "a.xlsx"); fs.writeFileSync(f, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  await page.setInputFiles("#f1", f);
  assert.equal(await text("cOk"), "2명");
  assert.equal(await text("cSum"), "합계 1,100,000원");
  assert.equal(await text("cFix"), "0명");

  // 3) 내려받은 엑셀
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#down")]);
  const out = XLSX.read(fs.readFileSync(await dl.path()));
  const rows = XLSX.utils.sheet_to_json(out.Sheets["국세청제출용"], { header: 1 });
  assert.deepEqual(rows[2], [2, "이아라", "010101-4234567", "41", "금전", 2, 100000]);
  assert.deepEqual(out.SheetNames, ["국세청제출용", "확인필요", "뺀 줄", "교인별 상세"]);

  // 4) 머리글이 없으면 알림
  fs.writeFileSync(path.join(tmp, "b.csv"), "가,나\n1,2\n");
  await page.setInputFiles("#f1", path.join(tmp, "b.csv"));
  assert((await text("msg")).includes("열을 찾지 못했습니다"));
  await b.close(); console.log("OK");
})().catch((e) => { console.error(e); process.exit(1); });
