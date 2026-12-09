// 값 다듬기 단위 점검: npm run test:unit
import { chosung, csvCell, decodeText, guessField, isChosungOnly, maskRrn, normDate, normGender, normPhone, normRrn, normStatus, parseAmount, parseCsv } from "../shared/normalize";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(ok ? "✓" : "✗", name, ok ? "" : `\n    got ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);
};

eq("초성", chosung("김민수"), "ㄱㅁㅅ");
eq("초성 섞임", chosung("A김"), "Aㄱ");
eq("초성만인지", [isChosungOnly("ㄱㅁ"), isChosungOnly("김ㅁ"), isChosungOnly("")], [true, false, false]);

eq("주민번호 하이픈", normRrn("650302-1234567"), "6503021234567");
eq("주민번호 2000년대", normRrn("0503024234567"), "0503024234567");
eq("주민번호 틀린 날짜·성별", [normRrn("651302-1234567"), normRrn("650302-9234567"), normRrn("65030212345")], [null, null, null]);
eq("주민번호 가리기", maskRrn("6503021234567"), "650302-1******");
eq("금액", ["30,000", "5만", "1만5천", "3천원", "0", "abc", ""].map(parseAmount), [30000, 50000, 15000, 3000, null, null, null]);

eq("날짜 점", normDate("1965.3.2"), "1965-03-02");
eq("날짜 붙임", normDate("19650302"), "1965-03-02");
eq("날짜 두 자리 연도", normDate("65-03-02"), "1965-03-02");
eq("날짜 두 자리 최근", normDate("05.03.02"), "2005-03-02");
eq("날짜 한글", normDate("1965년 3월 2일"), "1965-03-02");
eq("날짜 슬래시", normDate("1965/03/02"), "1965-03-02");
eq("없는 날짜", normDate("1965-02-30"), null);
eq("엉뚱한 값", normDate("모름"), null);

eq("휴대폰", normPhone("01012345678"), "010-1234-5678");
eq("휴대폰 띄어쓰기", normPhone("010 1234 5678"), "010-1234-5678");
eq("집 전화는 그대로", normPhone("051-123-4567"), "051-123-4567");
eq("성별", [normGender("남"), normGender("여자"), normGender("F"), normGender("?")], ["남", "여", "여", null]);
eq("상태", [normStatus("재적"), normStatus("소천"), normStatus("전출"), normStatus("뭐지")], ["재적", "별세", "이명", null]);

eq("머리글 맞추기", ["성명", "핸드폰", "생년월일", "교구", "구역", "교적번호", "가족번호", "직분", "비고", "취미"].map(guessField),
  ["name", "phone", "birth", "group1", "group2", "ext_id", "household", "office", "memo", ""]);

eq("CSV 따옴표·쉼표·줄바꿈", parseCsv('이름,메모\r\n김민수,"집사, ""성가대""\n2부"\r\n\r\n이영희,\n'), [["이름", "메모"], ["김민수", '집사, "성가대"\n2부'], ["이영희", ""]]);
eq("CSV 칸 수식 막기", [csvCell("=SUM(A1)"), csvCell("a,b"), csvCell(null), csvCell("010-1")], ["'=SUM(A1)", '"a,b"', "", "010-1"]);

// EUC-KR 로 저장된 '김' (0xB1E8)
eq("EUC-KR CSV 읽기", decodeText(new Uint8Array([0xb1, 0xe8, 0x2c, 0x31])), "김,1");
eq("UTF-8 BOM 제거", decodeText(new TextEncoder().encode("﻿이름")), "이름");

if (fail) {
  console.log(`\n${fail}개 실패`);
  process.exit(1);
}
console.log("\n모두 통과");
