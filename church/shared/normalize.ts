import { type ImportField, STATUSES } from "./constants";

// ── 한글 초성 검색 ─────────────────────────────────────────
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
export function chosung(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.charCodeAt(0) - 0xac00;
    out += code >= 0 && code <= 11171 ? CHO[Math.floor(code / 588)] : ch;
  }
  return out;
}
export const isChosungOnly = (s: string) => s.length > 0 && [...s].every((ch) => CHO.includes(ch));

// ── 값 다듬기 (기존 프로그램 엑셀은 형식이 제각각) ──────────────
// "1965.3.2" "65-03-02" "19650302" "1965년 3월 2일" "1965/03/02" → "1965-03-02". 알 수 없으면 null.
export function normDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  const compact = s.replace(/\s/g, "");
  let mt = compact.match(/^(\d{4})(\d{2})(\d{2})$/) || compact.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (!mt) mt = compact.match(/^(\d{2,4})[.\-/년](\d{1,2})[.\-/월](\d{1,2})일?\.?$/);
  if (!mt) return null;
  [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  if (mt[1].length === 2) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1900) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// 휴대폰 → "010-1234-5678". 휴대폰 모양이 아니면 숫자·하이픈만 남긴 원래 값.
export function normPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const m = digits.match(/^(01[016789])(\d{3,4})(\d{4})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return raw.trim().replace(/[^\d-]/g, "");
}
export const phoneTail = (phone: string) => phone.replace(/\D/g, "").slice(-4);

export function normGender(raw: string): "남" | "여" | null {
  const s = raw.trim().toLowerCase();
  if (["남", "남자", "남성", "m", "male", "1"].includes(s)) return "남";
  if (["여", "여자", "여성", "f", "female", "2"].includes(s)) return "여";
  return null;
}

export function normStatus(raw: string): (typeof STATUSES)[number] | null {
  const s = raw.trim();
  if (!s) return null;
  if ((STATUSES as readonly string[]).includes(s)) return s as (typeof STATUSES)[number];
  if (/새|신입|등록중/.test(s)) return "새가족";
  if (/결석|휴면|미출석/.test(s)) return "장기결석";
  if (/이명|전출/.test(s)) return "이명";
  if (/별세|소천|사망/.test(s)) return "별세";
  if (/제적|탈퇴/.test(s)) return "제적";
  if (/재적|출석|정상|교인/.test(s)) return "재적";
  return null;
}

// ── 엑셀 머리글 → 우리 항목 자동 맞추기 ─────────────────────
// shortcut: 머리글 낱말로만 맞춥니다. 업체별 내보내기 형식을 받으면 그 머리글을 여기에 더하고, 이후 AI 맞추기로 넘어갑니다.
const HEADER_WORDS: [ImportField, RegExp][] = [
  ["ext_id", /^(교적)?번호$|교적번호|성도번호|고유번호|^id$/i],
  ["household", /가족번호|가구번호|세대번호|세대주|가장/],
  ["relation", /관계/],
  ["name", /^(이름|성명|성도명|교인명|성도)$/],
  ["gender", /성별/],
  ["birth", /생년월일|생일|출생/],
  ["phone", /휴대|핸드폰|모바일|연락처|전화/],
  ["address", /주소/],
  ["email", /이메일|메일|e-?mail/i],
  ["office", /직분|직책|직급/],
  ["status", /상태|구분/],
  ["registered_on", /등록일|등록일자|입교일/],
  ["baptized_on", /세례/],
  ["prev_church", /이전\s*교회|전\s*교회|출신\s*교회/],
  ["group1", /교구|^부서$/],
  ["group2", /구역|셀|목장|속회/],
  ["memo", /메모|비고|특이/],
];
export function guessField(header: string): ImportField | "" {
  const h = header.trim();
  for (const [f, re] of HEADER_WORDS) if (re.test(h)) return f;
  return "";
}

// ── CSV 읽기 ────────────────────────────────────────────
// 한국 엑셀의 "CSV로 저장"은 보통 EUC-KR(CP949)이라, UTF-8로 깨지면 EUC-KR로 다시 읽습니다.
export function decodeText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("�")) return utf8.replace(/^﻿/, "");
  return new TextDecoder("euc-kr").decode(bytes);
}

// 따옴표·쉼표·줄바꿈이 든 칸까지 읽는 CSV 파서. 빈 줄은 버립니다.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

// CSV 칸 하나: 엑셀이 수식으로 실행하지 않게 =,+,-,@ 로 시작하면 앞에 ' 를 붙입니다.
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ── 주민등록번호 (기부금영수증용) ────────────────────────────
// "650302-1234567" "6503021234567" → "6503021234567". 형식이 틀리면 null.
// 2020년 10월부터 뒷자리가 무작위라 검증 숫자는 보지 않습니다.
export function normRrn(raw: string): string | null {
  const d = raw.replace(/[\s-]/g, "");
  if (!/^\d{13}$/.test(d)) return null;
  const g = Number(d[6]);
  if (g < 1 || g > 8) return null;
  const century = g <= 2 || g === 5 || g === 6 ? 1900 : 2000;
  return normDate(`${century + Number(d.slice(0, 2))}${d.slice(2, 6)}`) ? d : null;
}
export const maskRrn = (d: string) => `${d.slice(0, 6)}-${d[6]}******`;
export const fmtRrn = (d: string) => `${d.slice(0, 6)}-${d.slice(6)}`;

// 헌금 금액 입력: "12,000" "5만" "1만5천" "3천" → 원. 알 수 없으면 null.
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[\s,원]/g, "");
  const m = s.match(/^(?:(\d+)만)?(?:(\d+)천)?(\d*)$/);
  if (!s || !m) return null;
  const n = Number(m[1] || 0) * 10000 + Number(m[2] || 0) * 1000 + Number(m[3] || 0);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
