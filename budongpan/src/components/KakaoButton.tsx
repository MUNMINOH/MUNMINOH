// 카카오 로그인 버튼 (카카오 디자인 가이드: 노란 바탕 #FEE500, 검은 말풍선, 글자 85% 검정)
export function KakaoButton({ next, label = "카카오로 시작하기", block }: { next?: string; label?: string; block?: boolean }) {
  const href = `/api/auth/kakao/start${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <a className={`btn kakao${block ? " block lg" : ""}`} href={href}>
      <KakaoMark />
      {label}
    </a>
  );
}

export function KakaoMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#000" d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.48c-.08.3.26.55.52.38l4.15-2.74c.53.07 1.07.11 1.62.11 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
    </svg>
  );
}
