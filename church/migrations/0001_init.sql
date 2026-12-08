-- 교적노트(가칭) 첫 스키마. 모든 교회 자료 표는 church_id 로 나뉘고, 서버의 모든 조회가 로그인한 사용자의 church_id 로 거릅니다.
CREATE TABLE churches (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'pastor', 'leader', 'finance')),
  pw_hash TEXT NOT NULL,
  pw_salt TEXT NOT NULL,
  agreed_at TEXT, -- 교회 가입 때 이용약관·개인정보 처리방침에 각각 동의한 시각
  terms_version TEXT,
  disabled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX users_church ON users(church_id);

-- 교역자·구역장이 맡은 교구·구역 (아래 단계 포함해서 봄)
CREATE TABLE user_groups (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, group_id)
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  last_seen TEXT NOT NULL DEFAULT (datetime('now')) -- 2시간 쓰지 않으면 끊김
);

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (bucket, key, window)
);

-- 교구 → 구역처럼 단계가 있는 조직. 선교회·찬양대도 같은 표 (parent_id 없음)
-- 교회 자료 표의 id 는 AUTOINCREMENT: 지운 id 를 다른 교회가 다시 받지 않게
CREATE TABLE groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  parent_id INTEGER REFERENCES groups(id),
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  imported INTEGER NOT NULL DEFAULT 0 -- 1: 엑셀 가져오기가 관리하는 교구·구역 (다시 가져오면 이 그룹들 안에서 소속을 바꿈)
);
-- parent_id 가 NULL 인 맨 위 그룹끼리도 이름이 겹치지 않게 (UNIQUE 는 NULL 을 서로 다르게 봄)
CREATE UNIQUE INDEX groups_unique_name ON groups(church_id, COALESCE(parent_id, 0), name);

CREATE TABLE households (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  ext_key TEXT, -- 가져온 엑셀의 가족번호 (다시 가져올 때 같은 가족으로 묶기)
  UNIQUE (church_id, ext_key)
);

-- shortcut: 연락처·주소는 D1 저장 암호화(Cloudflare 기본)에만 기대고 칸 단위 암호화는 하지 않습니다.
-- 주민등록번호를 받는 기부금영수증 단계에서 별도 표 + 칸 단위 암호화로 넣습니다.
CREATE TABLE members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  household_id INTEGER REFERENCES households(id),
  ext_id TEXT, -- 기존 프로그램 교적번호
  name TEXT NOT NULL,
  name_cho TEXT NOT NULL, -- 초성 검색용
  gender TEXT CHECK (gender IN ('남', '여')),
  birth TEXT,
  phone TEXT,
  phone_tail TEXT,
  address TEXT,
  email TEXT,
  office TEXT,
  status TEXT NOT NULL DEFAULT '재적',
  registered_on TEXT,
  baptized_on TEXT,
  prev_church TEXT,
  relation TEXT,
  memo TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (church_id, ext_id)
);
CREATE INDEX members_church_name ON members(church_id, name);
CREATE INDEX members_church_cho ON members(church_id, name_cho);
CREATE INDEX members_church_tail ON members(church_id, phone_tail);
CREATE INDEX members_household ON members(household_id);

CREATE TABLE member_groups (
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (member_id, group_id)
);
CREATE INDEX member_groups_group ON member_groups(group_id);

-- 상태·직분·교구 등 바뀐 기록
CREATE TABLE member_history (
  id INTEGER PRIMARY KEY,
  church_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  actor_id INTEGER,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX member_history_member ON member_history(member_id, id);

-- 접속 기록: 누가 언제 어떤 성도를 보고·고치고·내보냈는지. 지우거나 고치는 API 는 만들지 않습니다.
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  church_id INTEGER NOT NULL,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  ip TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX audit_church ON audit_logs(church_id, id);
