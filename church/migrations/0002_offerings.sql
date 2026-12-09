-- 헌금·기부금영수증. 헌금은 재정 권한만 보고(관리자는 교회가 켜야), 지우지 않고 취소 기록만 남깁니다.

-- 기부금영수증에 찍을 단체 정보, 관리자도 헌금을 볼지
ALTER TABLE churches ADD COLUMN biz_no TEXT;        -- 고유번호(사업자등록번호)
ALTER TABLE churches ADD COLUMN address TEXT;       -- 소재지
ALTER TABLE churches ADD COLUMN rep_name TEXT;      -- 대표자(담임목사)
ALTER TABLE churches ADD COLUMN basis TEXT;          -- 기부금단체 근거법령 (비면 기본값)
ALTER TABLE churches ADD COLUMN admin_finance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE churches ADD COLUMN admin_finance_by INTEGER; -- 누가·언제 켜고 껐나 (재정 화면에 보여 줌)
ALTER TABLE churches ADD COLUMN admin_finance_at TEXT;

CREATE TABLE offering_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (church_id, name)
);

CREATE TABLE offerings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  member_id INTEGER,  -- NULL: 무명 헌금. 외래키를 걸지 않음: 성도를 지워도 재정 기록의 번호는 그대로 (번호는 다시 쓰지 않음)
  donor_name TEXT,    -- 입력 때 이름 (성도를 지워도 재정 기록은 남음)
  type_id INTEGER NOT NULL REFERENCES offering_types(id),
  amount INTEGER NOT NULL CHECK (amount > 0),                 -- 원
  date TEXT NOT NULL,                                         -- YYYY-MM-DD (헌금한 날)
  memo TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  canceled_at TEXT,
  canceled_by INTEGER,
  cancel_reason TEXT
);
CREATE INDEX offerings_church_date ON offerings(church_id, date);
CREATE INDEX offerings_member ON offerings(member_id, date);

-- 주민등록번호: 기부금영수증을 원하는 성도만 넣고, AES-GCM 으로 암호화해 따로 둡니다 (교회·성도 번호에 묶어서 다른 행에 옮겨 붙여도 못 풂). 목록 API 는 가린 값만 돌려줍니다.
CREATE TABLE member_rrn (
  member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  church_id INTEGER NOT NULL,
  rrn_enc TEXT NOT NULL,
  rrn_masked TEXT NOT NULL, -- 650302-1******
  requested_via TEXT NOT NULL, -- 본인이 어떻게 신청했나 (서면 신청서·본인 전화 등). 주민번호는 신청한 사람만
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 발급한 기부금영수증. 발급 당시 기부자·교회 정보·금액·주민번호(암호문)를 그대로 남깁니다 (발급명세 5년 보관).
-- 성도를 지워도 남아야 해서 member_id 에 외래키를 걸지 않습니다.
CREATE TABLE receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  church_id INTEGER NOT NULL REFERENCES churches(id),
  member_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  serial TEXT NOT NULL,          -- 2026-0001
  donor_name TEXT NOT NULL,
  donor_address TEXT,
  rrn_enc TEXT,                  -- member_rrn 암호문 복사 (풀 때 교회·성도 번호로)
  amount INTEGER NOT NULL,
  church_name TEXT NOT NULL,
  church_biz_no TEXT NOT NULL,
  church_address TEXT,
  church_rep TEXT,
  basis TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now', '+9 hours')), -- 한국 시각 (영수증 발급일)
  issued_by INTEGER NOT NULL,
  replaced_by INTEGER,           -- 금액·주민번호가 바뀌어 다시 발급하면 새 영수증 id
  voided_at TEXT,                -- 헌금이 모두 취소돼 무효로 한 때
  UNIQUE (church_id, serial)
);
CREATE INDEX receipts_year ON receipts(church_id, year, member_id);
