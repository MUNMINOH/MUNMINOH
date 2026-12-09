// 가입 경로: 공유 링크 끝에 ?from=shorts 처럼 붙이면 어디서 왔는지 나눠 볼 수 있어요.
// 브라우저는 처음 들어온 경로를 30일 동안 기억했다가 가입할 때 한 번만 보내고,
// 서버는 회원과 연결하지 않은 날짜·경로별 숫자만 남겨요.

export type RawSource = { s?: string; c?: string; r?: string };

const slug = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, "").slice(0, max) : "";

export const refHost = (v: unknown) =>
  typeof v === "string" ? v.toLowerCase().replace(/^(www|m)\./, "").replace(/[^a-z0-9.-]/g, "").slice(0, 60) : "";

export function normalizeSource(raw: unknown): { source: string; campaign: string } {
  const o = (raw && typeof raw === "object" ? raw : {}) as RawSource;
  const s = slug(o.s, 30);
  const r = refHost(o.r);
  return { source: s || (r ? `ref:${r}` : "direct"), campaign: slug(o.c, 40) };
}

// 링크에 붙이는 값 → 운영 화면 이름
const FROM: Record<string, string> = {
  shorts: "유튜브 쇼츠", youtube: "유튜브", yt: "유튜브",
  insta: "인스타그램", instagram: "인스타그램", reels: "인스타그램 릴스",
  threads: "스레드", tiktok: "틱톡", x: "X(트위터)",
  kakao: "카카오톡", openchat: "카카오 오픈채팅", band: "밴드",
  blog: "블로그", cafe: "카페", naver: "네이버",
  pwa: "홈 화면 앱", android: "안드로이드 앱", share: "글 공유 링크",
  friend: "지인 소개", invite: "지인 소개", email: "메일", qr: "QR 코드", offline: "오프라인",
};

// 들어온 사이트 도메인 → 이름
const REF: [RegExp, string][] = [
  [/(^|\.)google\./, "구글 검색"],
  [/(^|\.)naver\.com$/, "네이버"],
  [/(^|\.)daum\.net$/, "다음"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "유튜브"],
  [/(^|\.)instagram\.com$/, "인스타그램"],
  [/(^|\.)threads\.(net|com)$/, "스레드"],
  [/(^|\.)facebook\.com$/, "페이스북"],
  [/(^|\.)bing\.com$/, "빙 검색"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "X(트위터)"],
  [/(^|\.)kakao\.com$/, "카카오"],
];

export function sourceLabel(source: string): string {
  if (source === "direct") return "직접 방문·알 수 없음";
  if (source.startsWith("ref:")) {
    const h = source.slice(4);
    const hit = REF.find(([re]) => re.test(h));
    return hit ? `${hit[1]} (링크 없이)` : h;
  }
  return FROM[source] ?? source;
}
