-- 관심 매물 (로그인한 회원만)
CREATE TABLE favorites (
  user_id INTEGER NOT NULL REFERENCES users(id),
  listing_id INTEGER NOT NULL REFERENCES listings(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX favorites_listing ON favorites(listing_id);

-- 카카오 로그인: 카카오 회원번호로 계정을 찾아요
ALTER TABLE users ADD COLUMN kakao_id TEXT;
CREATE UNIQUE INDEX users_kakao ON users(kakao_id) WHERE kakao_id IS NOT NULL;

-- 카카오로 처음 온 사람이 약관에 동의하기 전까지 잠깐 들고 있는 정보 (10분)
CREATE TABLE oauth_pending (
  token_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  email TEXT,
  nickname TEXT,
  next TEXT,
  expires_at TEXT NOT NULL
);
