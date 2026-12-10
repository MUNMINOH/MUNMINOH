-- 크리에이터 포털: 가입하면 코드(링크의 ?ref=)와 비밀 열쇠(token)를 받음. 열쇠는 해시만 저장.
CREATE TABLE creators (
  code TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tiktok TEXT NOT NULL,
  contact TEXT NOT NULL,
  ts INTEGER NOT NULL
);

-- 크리에이터가 낸 영상. views = 크리에이터가 적은 조회수, verified_views = 운영자가 링크를 열어 확인한 조회수(게시 7일 뒤 기준)
CREATE TABLE videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  views INTEGER NOT NULL DEFAULT 0,
  verified_views INTEGER,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  ts INTEGER NOT NULL,
  reviewed_ts INTEGER
);
CREATE INDEX videos_code ON videos (code);
CREATE INDEX videos_status ON videos (status);
