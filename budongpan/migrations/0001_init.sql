-- 부동판 첫 데이터베이스 구조 (Cloudflare D1 = SQLite)

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  pw_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',            -- user | admin
  agreed_at TEXT NOT NULL,                       -- 이용약관·개인정보 처리방침 동의 시각
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- 라운지(업계) 인증: 글에는 업종·연차 구간만 보입니다
  lounge_industry TEXT,
  lounge_years TEXT,
  lounge_verified_at TEXT,
  -- 개업공인중개사 인증: 매물 광고에 법정 표시 사항으로 그대로 보입니다
  broker_verified_at TEXT,
  broker_office TEXT,
  broker_reg_no TEXT,
  broker_name TEXT,
  broker_phone TEXT,
  broker_address TEXT,
  -- 구인 회사 인증 (사업자등록증명원 확인)
  recruiter_verified_at TEXT,
  recruiter_company TEXT,
  recruiter_biz_no TEXT
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX sessions_user ON sessions(user_id);

-- 인증 신청. 서류(doc_key)와 회사 이메일은 확인이 끝나면 바로 지웁니다.
CREATE TABLE verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                            -- lounge | broker | recruiter
  method TEXT NOT NULL,                          -- email | doc
  status TEXT NOT NULL DEFAULT 'pending',        -- pending | approved | rejected | expired
  payload TEXT NOT NULL DEFAULT '{}',            -- JSON: 업종, 연차, 사무소 정보 등
  doc_key TEXT,
  doc_type TEXT,
  doc_deleted_at TEXT,
  email_code_hash TEXT,
  email_code_expires TEXT,
  email_tries INTEGER NOT NULL DEFAULT 0,
  reject_reason TEXT,
  reviewer_id INTEGER,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX verifications_status ON verifications(status, created_at);
CREATE INDEX verifications_user ON verifications(user_id);

CREATE TABLE listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broker_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  property_type TEXT NOT NULL,
  deal_type TEXT NOT NULL,
  price INTEGER NOT NULL,                        -- 만원. 매매가 또는 보증금
  monthly_rent INTEGER,                          -- 만원. 월세일 때
  land_area REAL,                                -- ㎡
  floor_area REAL,                               -- ㎡ (연면적·전용면적)
  floors_above INTEGER,
  floors_below INTEGER,
  approval_date TEXT,                            -- 사용승인일 YYYY-MM-DD
  zoning TEXT,
  road TEXT,                                     -- 접한 도로
  address TEXT NOT NULL,                         -- 소재지
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  pnu TEXT,
  is_stay INTEGER NOT NULL DEFAULT 0,            -- 호스텔·숙박 매물 카테고리
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',         -- active | closed | hidden (신고 확인 후 비노출)
  views INTEGER NOT NULL DEFAULT 0,
  call_clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX listings_geo ON listings(status, lat, lng);
CREATE INDEX listings_broker ON listings(broker_id);

CREATE TABLE inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id INTEGER,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX inquiries_listing ON inquiries(listing_id);

CREATE TABLE posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lounge TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  author_industry TEXT NOT NULL,                 -- 쓴 시점의 업종·연차 (나중에 바뀌어도 글 표시는 그대로)
  author_years TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible',        -- visible | temp_hidden (임시조치) | removed | deleted
  hidden_at TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX posts_lounge ON posts(lounge, status, created_at);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  author_industry TEXT NOT NULL,
  author_years TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible',
  hidden_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX comments_post ON comments(post_id, created_at);

CREATE TABLE post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES users(id),
  company_name TEXT NOT NULL,
  industry TEXT NOT NULL,
  role TEXT NOT NULL,
  employment_type TEXT NOT NULL,
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  salary TEXT NOT NULL DEFAULT '',
  experience TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  apply_url TEXT,
  apply_email TEXT,
  deadline TEXT,                                 -- YYYY-MM-DD, 없으면 상시
  status TEXT NOT NULL DEFAULT 'open',           -- open | closed | hidden
  views INTEGER NOT NULL DEFAULT 0,
  apply_clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX jobs_open ON jobs(status, created_at);

-- 신고 (허위매물, 권리침해 등)
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL,                     -- listing | post | comment | job
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',              -- 로그인 없이 권리침해 신고할 때 연락처
  reporter_id INTEGER,
  reporter_key TEXT NOT NULL,                    -- 같은 사람 중복 신고 판별용 (회원 id 또는 IP 해시)
  status TEXT NOT NULL DEFAULT 'open',           -- open | accepted | dismissed
  resolved_at TEXT,
  resolver_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX reports_open ON reports(status, created_at);
CREATE UNIQUE INDEX reports_dedupe ON reports(target_type, target_id, reporter_key);

-- 임시조치된 글에 대한 글쓴이의 재게시 요청(이의 제기)
CREATE TABLE objections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',           -- open | restored | kept_hidden
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 단순 횟수 제한 (문의·신고·로그인 남용 방지)
CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key, window)
);

-- 운영 기록 (누가 언제 무엇을 숨기거나 승인했는지)
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
