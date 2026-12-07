-- 오픈 이벤트를 2026-12-07(오늘)부터로 앞당김: 이미 매물을 올린 중개사도 얼리버드로 인정
UPDATE users SET early_bird_at = datetime('now')
WHERE early_bird_at IS NULL AND deleted_at IS NULL
  AND id IN (SELECT broker_id FROM listings WHERE seller_kind = 'broker' AND status = 'active');
