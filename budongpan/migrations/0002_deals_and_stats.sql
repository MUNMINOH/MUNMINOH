-- 실거래 캐시: 국토부 상업업무용 매매 신고를 시군구·월 단위로 받아 둡니다 (공공데이터포털 호출 줄이기)
CREATE TABLE deal_cache (
  sgg TEXT NOT NULL,                  -- 시군구 코드 5자리
  ymd TEXT NOT NULL,                  -- 계약 연월 YYYYMM
  rows TEXT NOT NULL,                 -- JSON 배열
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (sgg, ymd)
);

-- 중개사 성과 리포트: 매물별 하루 조회·전화·문의 수 (한국 날짜 기준)
CREATE TABLE listing_daily (
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  d TEXT NOT NULL,                    -- YYYY-MM-DD (KST)
  views INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0,
  inquiries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (listing_id, d)
);
