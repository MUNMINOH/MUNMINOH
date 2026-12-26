-- 다녀온 이야기. 로그인이 없어서 글쓴이 열쇠(token)를 브라우저에 주고 해시만 저장한다.
CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0, -- 0 보임, 1 신고가 쌓여 자동으로 가림, 2 운영자가 가림, 3 운영자가 확인하고 살림(다시 자동으로 가리지 않음)
  ts INTEGER NOT NULL
);
CREATE INDEX reviews_ts ON reviews (ts);
CREATE INDEX reviews_city ON reviews (city, ts);

-- 신고: 같은 접속 주소에서는 같은 글을 한 번만 센다. who 는 30일마다 바뀌는 소금값과 섞은 해시. 30일 뒤 지운다.
CREATE TABLE reports (
  review_id TEXT NOT NULL,
  who TEXT NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (review_id, who)
);

-- 도배 막기. who = 접속 주소를 그날만 쓰는 소금값과 섞은 해시. 하루 지나면 지운다.
CREATE TABLE hits (who TEXT NOT NULL, kind TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX hits_who ON hits (who, kind, ts);
-- day = 날짜(도배 막기용) 또는 r숫자(신고용, 30일 단위)
CREATE TABLE salts (day TEXT PRIMARY KEY, v TEXT NOT NULL);
