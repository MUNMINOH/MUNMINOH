-- 가입 경로 통계: 회원과 연결하지 않고 날짜·경로별 숫자만 남겨요
-- source: 링크의 ?from= 값(예: shorts), 없으면 'ref:<들어온 사이트 도메인>', 둘 다 없으면 'direct'
CREATE TABLE signup_sources (
  day TEXT NOT NULL,                 -- 한국 시간 날짜 (YYYY-MM-DD)
  source TEXT NOT NULL,
  campaign TEXT NOT NULL DEFAULT '', -- 링크의 ?c= 또는 utm_campaign 값
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, source, campaign)
);
