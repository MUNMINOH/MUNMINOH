-- 회원 탈퇴: 행은 남기되(라운지 글·매물 기록과 연결) 개인정보는 지우고 탈퇴 시각만 남깁니다.
ALTER TABLE users ADD COLUMN deleted_at TEXT;
