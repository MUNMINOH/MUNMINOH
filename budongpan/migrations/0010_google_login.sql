-- 구글 로그인: 구글 계정 고유번호(sub)로 계정을 찾아요
ALTER TABLE users ADD COLUMN google_id TEXT;
CREATE UNIQUE INDEX users_google ON users(google_id) WHERE google_id IS NOT NULL;
