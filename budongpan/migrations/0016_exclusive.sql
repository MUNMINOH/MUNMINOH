-- 전속 표시: 중개사가 전속중개계약서와 등기사항전부증명서를 내고 운영자가 확인한 매물에만 '전속'을 붙여요.
-- exclusive_until 은 확인한 전속중개계약의 만료일(YYYY-MM-DD, 한국 날짜). 지나면 표시가 저절로 사라져요.
ALTER TABLE listings ADD COLUMN exclusive_until TEXT;

CREATE TABLE exclusive_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',        -- pending | approved | rejected | expired
  contract_start TEXT NOT NULL,                  -- 전속중개계약 시작일
  contract_end TEXT NOT NULL,                    -- 전속중개계약 만료일
  contract_key TEXT,                             -- 전속중개계약서 사본 (확인 뒤 바로 삭제)
  contract_type TEXT,
  registry_key TEXT,                             -- 등기사항전부증명서 (확인 뒤 바로 삭제)
  registry_type TEXT,
  reject_reason TEXT,
  reviewer_id INTEGER,
  reviewed_at TEXT,
  doc_deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX exclusive_claims_status ON exclusive_claims(status, created_at);
CREATE INDEX exclusive_claims_listing ON exclusive_claims(listing_id);
