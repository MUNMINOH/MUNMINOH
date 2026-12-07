-- 건물주(소유자) 직접 매물
--  - 소유자 인증: 등기사항전부증명서로 운영자가 확인. 이름·연락처는 공개하지 않습니다.
--  - 소유자가 올린 매물은 운영자가 인증한 부동산과 같은지 검수한 뒤 공개합니다 (status = 'review' → 'active').
ALTER TABLE users ADD COLUMN owner_verified_at TEXT;
ALTER TABLE users ADD COLUMN owner_name TEXT;      -- 등기부상 소유자 이름 (비공개)
ALTER TABLE users ADD COLUMN owner_phone TEXT;     -- 연락처 (비공개)
ALTER TABLE users ADD COLUMN owner_property TEXT;  -- 등기부로 확인한 부동산 소재지 (매물 검수용)

ALTER TABLE listings ADD COLUMN seller_kind TEXT NOT NULL DEFAULT 'broker';  -- broker | owner
ALTER TABLE listings ADD COLUMN review_note TEXT;                            -- 검수 반려 사유
